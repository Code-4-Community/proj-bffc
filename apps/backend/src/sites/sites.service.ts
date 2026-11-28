import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Site } from '../entities/site.entity';
import { Address } from '../entities/address.entity';
import { SiteResponseDto } from './dto/site-response.dto';
import { CreateSiteDto } from './dto/create-site.dto';

@Injectable()
export class SitesService {
  private readonly s3Region: string;
  private readonly s3Bucket: string;

  constructor(
    @InjectRepository(Site) private siteRepo: Repository<Site>,
    private dataSource: DataSource,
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
   * Creates a site and its address
   * The FK lives on addresses.site_id, so the site is inserted first.
   * If either insert fails, the whole transaction is rolled back.
   */
  async create(dto: CreateSiteDto): Promise<SiteResponseDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const site = await queryRunner.manager.save(
        queryRunner.manager.create(Site, {
          name: dto.name,
          type: dto.type,
          history: dto.history,
          accessibility: dto.accessibility,
          foundingDate: dto.foundingDate,
          hoursOpen: dto.hoursOpen,
        }),
      );

      const address = await queryRunner.manager.save(
        queryRunner.manager.create(Address, {
          street: dto.address.street,
          city: dto.address.city,
          state: dto.address.state,
          zip: dto.address.zip,
          location: {
            type: 'Point',
            // GeoJSON order is [longitude, latitude]
            coordinates: [dto.address.longitude, dto.address.latitude],
          },
          site,
        }),
      );

      await queryRunner.commitTransaction();

      // Site doesn't own the relation, so attach the address for the response
      site.address = address;
      return this.mapToDto(site);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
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
