import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  AccessTokenPayload,
  COGNITO_GROUPS,
} from '../aws/cognito/cognito.types';
import { Announcement } from '../entities/announcement.entity';
import { Site } from '../entities/site.entity';
import { User, UserType } from '../entities/user.entity';
import { AnnouncementResponseDto } from './dto/announcement-response.dto';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { CreatedAnnouncementResponseDto } from './dto/created-announcement-response.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(Announcement)
    private readonly announcementRepo: Repository<Announcement>,
    @InjectRepository(Site)
    private readonly siteRepo: Repository<Site>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /**
   * All announcements for `siteId`, newest published date first.
   * Unknown site → 404. Known site with none → `[]`.
   */
  async findAllBySiteId(siteId: string): Promise<AnnouncementResponseDto[]> {
    const siteExists = await this.siteRepo.exists({ where: { id: siteId } });
    if (!siteExists) {
      throw new NotFoundException(`Site with ID ${siteId} not found`);
    }

    const announcements = await this.announcementRepo.find({
      where: { site: { id: siteId } },
      relations: { steward: true },
      order: { date: 'DESC', id: 'DESC' },
    });

    return announcements.map((announcement) => this.mapToDto(announcement));
  }

  /**
   * Publishes an announcement to a site, authored by the caller.
   * Admins may post to any site; stewards only to sites they steward.
   *
   * @param caller - The verified token payload, or `null` when auth is disabled.
   * @throws {NotFoundException} If `dto.siteId` does not match a site.
   * @throws {ForbiddenException} If there is no linked user account for the
   *   caller, or a steward posts to a site they do not steward.
   */
  async create(
    dto: CreateAnnouncementDto,
    caller: AccessTokenPayload | null,
  ): Promise<CreatedAnnouncementResponseDto> {
    const site = await this.siteRepo.findOne({
      where: { id: dto.siteId },
      relations: { steward: true },
    });
    if (!site) {
      throw new NotFoundException(`Site with ID ${dto.siteId} not found`);
    }

    // An announcement needs an author, so a caller is required even when
    // auth is disabled.
    if (!caller?.sub) {
      throw new ForbiddenException(
        'Posting an announcement requires an authenticated user',
      );
    }
    const author = await this.userRepo.findOne({
      where: { cognitoSub: caller.sub },
    });
    if (!author) {
      throw new ForbiddenException('No user account is linked to this login');
    }

    const groups = caller['cognito:groups'] ?? [];
    const isAdmin = groups.includes(COGNITO_GROUPS[UserType.ADMIN]);
    if (!isAdmin && site.steward?.cognitoSub !== caller.sub) {
      throw new ForbiddenException(
        'Stewards can only post announcements to their own site',
      );
    }

    const saved = await this.announcementRepo.save(
      this.announcementRepo.create({
        info: dto.body.trim(),
        date: todayInBoston(),
        site,
        steward: author,
      }),
    );
    return this.mapToCreatedDto(saved);
  }

  /**
   * Partially updates an announcement. Only fields present in `dto` change.
   * Admins may edit any announcement; stewards only those on sites they steward.
   *
   * @param caller - The verified token payload, or `null` when auth is disabled.
   * @throws {BadRequestException} If `dto` contains no fields to update.
   * @throws {NotFoundException} If `id` does not match an announcement.
   * @throws {ForbiddenException} If a steward edits an announcement on a site
   *   they do not steward.
   */
  async update(
    id: string,
    dto: UpdateAnnouncementDto,
    caller: AccessTokenPayload | null,
  ): Promise<AnnouncementResponseDto> {
    if (dto.content === undefined && dto.date === undefined) {
      throw new BadRequestException(
        'Request body must include at least one of: content, date',
      );
    }

    const announcement = await this.announcementRepo.findOne({
      where: { id },
      relations: { site: { steward: true }, steward: true },
    });
    if (!announcement) {
      throw new NotFoundException(`Announcement with ID ${id} not found`);
    }

    // Mirrors plants: ownership is only enforced when auth is on.
    if (caller) {
      const groups = caller['cognito:groups'] ?? [];
      const isAdmin = groups.includes(COGNITO_GROUPS[UserType.ADMIN]);
      if (!isAdmin && announcement.site.steward?.cognitoSub !== caller.sub) {
        throw new ForbiddenException(
          'Stewards can only edit announcements on their own site',
        );
      }
    }

    if (dto.content !== undefined) {
      announcement.info = dto.content.trim();
    }
    if (dto.date !== undefined) {
      announcement.date = dto.date;
    }

    // save() diffs against the loaded entity, so only changed columns are updated
    const saved = await this.announcementRepo.save(announcement);
    return this.mapToDto(saved);
  }

  private mapToDto(announcement: Announcement): AnnouncementResponseDto {
    return {
      id: announcement.id,
      content: announcement.info,
      date: normalizeDate(announcement.date),
      author: {
        id: announcement.steward.id,
        name: announcement.steward.name,
      },
    };
  }

  private mapToCreatedDto(
    announcement: Announcement,
  ): CreatedAnnouncementResponseDto {
    return {
      id: announcement.id,
      siteId: announcement.site.id,
      body: announcement.info,
      createdAt: normalizeDate(announcement.date),
      authorId: announcement.steward.id,
    };
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeDate(value: string | Date): string {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(
      value.getDate(),
    )}`;
  }
  return String(value).slice(0, 10);
}

// Today's date as YYYY-MM-DD in Boston time, so a post at 11pm isn't dated tomorrow.
function todayInBoston(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
  }).format(new Date());
}