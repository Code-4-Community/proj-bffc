import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Address } from '../entities/address.entity';
import { Site } from '../entities/site.entity';
import { SiteResponseDto } from './dto/site-response.dto';
import { UpdateAddressDto, UpdateSiteDto } from './dto/update-site.dto';

type SiteChanges = Partial<
  Pick<
    Site,
    'name' | 'type' | 'history' | 'accessibility' | 'foundingDate' | 'hoursOpen'
  >
>;

type AddressChanges = Partial<
  Pick<Address, 'street' | 'city' | 'state' | 'zip' | 'location'>
>;

/** Fields needed to create an address for a site that doesn't have one. */
const NEW_ADDRESS_FIELDS: (keyof AddressChanges)[] = [
  'street',
  'city',
  'state',
  'zip',
  'location',
];

@Injectable()
export class SitesService {
  private readonly s3Region: string;
  private readonly s3Bucket: string;

  constructor(
    @InjectRepository(Site) private siteRepo: Repository<Site>,
    private readonly dataSource: DataSource,
  ) {
    this.s3Region = process.env.AWS_REGION ?? 'us-east-2';
    this.s3Bucket = process.env.AWS_MEDIA_BUCKET_NAME ?? '';
  }

  async findOne(id: string): Promise<SiteResponseDto> {
    const site = await this.siteRepo.findOne({
      where: { id },
      relations: [
        'steward',
        'address',
        'images',
        'videos',
        'plants',
        'partnerOrgs',
      ],
    });

    if (!site) {
      throw new NotFoundException(`Site with ID ${id} not found`);
    }

    return this.mapToDto(site);
  }

  /**
   * Partially updates a site and its address in one transaction. Only
   * provided fields change; a partial address keeps its other fields.
   * If the site has no address yet, a full address is required to create one.
   *
   * @throws {BadRequestException} If there is nothing to update, coordinates
   *   are incomplete, or a new address is missing fields.
   * @throws {NotFoundException} If `id` does not match a site.
   */
  async update(id: string, dto: UpdateSiteDto): Promise<SiteResponseDto> {
    const siteChanges = toSiteChanges(dto);
    const addressChanges = toAddressChanges(dto.address);

    if (isEmpty(siteChanges) && isEmpty(addressChanges)) {
      throw new BadRequestException(
        'Request body must include at least one site or address field to update',
      );
    }

    // If anything inside the callback throws, TypeORM rolls back every write.
    await this.dataSource.transaction(async (manager) => {
      const site = await manager.findOne(Site, {
        where: { id },
        relations: { address: true },
      });
      if (!site) {
        throw new NotFoundException(`Site with ID ${id} not found`);
      }

      if (!isEmpty(siteChanges)) {
        await manager.update(Site, { id }, siteChanges);
      }

      if (isEmpty(addressChanges)) {
        return;
      }

      if (site.address) {
        await manager.update(Address, { id: site.address.id }, addressChanges);
        return;
      }

      const missing = NEW_ADDRESS_FIELDS.filter(
        (field) => addressChanges[field] === undefined,
      ).map((field) => (field === 'location' ? 'latitude/longitude' : field));
      if (missing.length) {
        throw new BadRequestException(
          `Site has no address yet, so a full address is required. Missing: ${missing.join(
            ', ',
          )}`,
        );
      }
      await manager.insert(Address, { ...addressChanges, site: { id } });
    });

    return this.findOne(id);
  }

  private mapToDto(site: Site): SiteResponseDto {
    return {
      id: site.id,
      name: site.name,
      type: site.type,
      history: site.history,
      accessibility: site.accessibility,
      foundingDate: site.foundingDate ?? null,
      hoursOpen: site.hoursOpen ?? null,
      address: site.address
        ? {
            id: site.address.id,
            street: site.address.street,
            city: site.address.city,
            state: site.address.state,
            zip: site.address.zip,
            location: {
              type: site.address.location?.type ?? 'Point',
              coordinates: site.address.location?.coordinates as [
                number,
                number,
              ],
            },
          }
        : null,
      steward: site.steward
        ? {
            id: site.steward.id,
            name: site.steward.name,
          }
        : null,
      images: (site.images ?? []).map((img) => ({
        id: img.id,
        url: this.buildS3Url(img.s3Key),
      })),
      videos: (site.videos ?? []).map((vid) => ({
        id: vid.id,
        url: this.buildS3Url(vid.s3Key),
      })),
      plantInventory: (site.plants ?? []).map((plant) => ({
        id: plant.id,
        plantName: plant.plantName,
      })),
      partnerOrgs: (site.partnerOrgs ?? []).map((org) => ({
        id: org.id,
        name: org.name,
      })),
    };
  }

  private buildS3Url(s3Key: string): string {
    if (!this.s3Bucket) {
      return s3Key;
    }
    return `https://${this.s3Bucket}.s3.${this.s3Region}.amazonaws.com/${s3Key}`;
  }
}

function isEmpty(changes: object): boolean {
  return Object.keys(changes).length === 0;
}

function toSiteChanges(dto: UpdateSiteDto): SiteChanges {
  const changes: SiteChanges = {};
  if (dto.name !== undefined) changes.name = dto.name.trim();
  if (dto.type !== undefined) changes.type = dto.type;
  if (dto.history !== undefined) changes.history = dto.history.trim();
  if (dto.accessibility !== undefined) {
    changes.accessibility = dto.accessibility.trim();
  }
  if (dto.foundingDate !== undefined) {
    changes.foundingDate = dto.foundingDate.trim();
  }
  if (dto.hoursOpen !== undefined) changes.hoursOpen = dto.hoursOpen.trim();
  return changes;
}

function toAddressChanges(dto?: UpdateAddressDto): AddressChanges {
  const changes: AddressChanges = {};
  if (!dto) return changes;

  if (dto.street !== undefined) changes.street = dto.street.trim();
  if (dto.city !== undefined) changes.city = dto.city.trim();
  if (dto.state !== undefined) changes.state = dto.state.trim().toUpperCase();
  if (dto.zip !== undefined) changes.zip = dto.zip.trim();

  const hasLat = dto.latitude !== undefined;
  const hasLng = dto.longitude !== undefined;
  if (hasLat !== hasLng) {
    throw new BadRequestException(
      'latitude and longitude must be provided together, as numbers',
    );
  }
  if (hasLat && hasLng) {
    // GeoJSON order is [longitude, latitude]
    changes.location = {
      type: 'Point',
      coordinates: [dto.longitude as number, dto.latitude as number],
    };
  }
  return changes;
}
