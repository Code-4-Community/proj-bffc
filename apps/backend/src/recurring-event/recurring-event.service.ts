import {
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
import { RecurringEvent } from '../entities/recurring-event.entity';
import { Site } from '../entities/site.entity';
import { UserType } from '../entities/user.entity';
import { CreateRecurringEventDto } from './dto/create-recurring-event.dto';
import {
  RecurringEventQueryDto,
  SortOrder,
} from './dto/recurring-event-query.dto';
import {
  PaginatedRecurringEventsDto,
  RecurringEventDetailDto,
  RecurringEventResponseDto,
} from './dto/recurring-event-response.dto';

@Injectable()
export class RecurringEventService {
  constructor(
    @InjectRepository(RecurringEvent)
    private readonly recurringEventRepo: Repository<RecurringEvent>,
    @InjectRepository(Site)
    private readonly siteRepo: Repository<Site>,
  ) {}

  /**
   * All recurring events for `siteId`, sorted by date with pagination.
   * Unknown site -> 404. Known site with no events -> empty data array.
   */
  async findAllBySiteId(
    siteId: string,
    query: RecurringEventQueryDto,
  ): Promise<PaginatedRecurringEventsDto> {
    const siteExists = await this.siteRepo.exists({ where: { id: siteId } });
    if (!siteExists) {
      throw new NotFoundException(`Site with ID ${siteId} not found`);
    }

    const order = query.order === SortOrder.DESC ? 'DESC' : 'ASC';
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [events, total] = await this.recurringEventRepo.findAndCount({
      where: { site: { id: siteId } },
      relations: { site: true },
      order: { startDate: order, startTime: order, id: 'ASC' },
      skip,
      take: limit,
    });

    return {
      data: events.map((event) => this.mapToDto(event)),
      total,
      page,
      limit,
    };
  }

  /**
   * Creates a recurring event series for an existing site.
   *
   * @param caller - The verified token payload, or `null` when auth is disabled.
   * @throws {NotFoundException} If `dto.site_id` does not match a site.
   * @throws {ForbiddenException} If a steward targets a site they do not steward.
   */
  async createRecurringEvent(
    dto: CreateRecurringEventDto,
    caller: AccessTokenPayload | null,
  ): Promise<RecurringEventDetailDto> {
    const site = await this.siteRepo.findOne({
      where: { id: dto.site_id },
      relations: { steward: true },
    });
    if (!site) {
      throw new NotFoundException(`Site ${dto.site_id} not found`);
    }

    this.assertCanManageSite(caller, site);

    const created = this.recurringEventRepo.create({
      site,
      name: dto.name,
      description: dto.description,
      place: dto.place,
      startDate: dto.startDate,
      startTime: dto.startTime,
      endTime: dto.endTime,
      frequency: dto.frequency,
      endDate: dto.endDate,
      flyerS3Key: dto.flyerS3Key,
    });
    const saved = await this.recurringEventRepo.save(created);
    return this.mapToDetailDto(saved);
  }

  /**
   * Admins may manage any site. Stewards may only manage sites they steward,
   * matched by comparing the site steward's cognitoSub to the token's sub.
   * When auth is disabled there is no caller, so no check runs.
   */
  private assertCanManageSite(
    caller: AccessTokenPayload | null,
    site: Site,
  ): void {
    if (!caller) {
      return;
    }
    const groups = caller['cognito:groups'] ?? [];
    if (groups.includes(COGNITO_GROUPS[UserType.ADMIN])) {
      return;
    }
    if (!caller.sub || site.steward?.cognitoSub !== caller.sub) {
      throw new ForbiddenException(
        'Stewards can only create recurring events for their own site',
      );
    }
  }

  private mapToDetailDto(event: RecurringEvent): RecurringEventDetailDto {
    const dto: RecurringEventDetailDto = {
      ...this.mapToDto(event),
      frequency: event.frequency,
    };
    if (event.endTime) {
      dto.endTime = normalizeTime(event.endTime);
    }
    if (event.endDate) {
      dto.endDate = normalizeDate(event.endDate);
    }
    if (event.flyerS3Key) {
      dto.flyerS3Key = event.flyerS3Key;
    }
    return dto;
  }

  private mapToDto(event: RecurringEvent): RecurringEventResponseDto {
    return {
      id: event.id,
      site: { id: event.site.id, name: event.site.name },
      name: event.name,
      date: normalizeDate(event.startDate),
      time: normalizeTime(event.startTime),
      description: event.description,
      place: event.place,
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

function normalizeTime(value: string | Date): string {
  if (value instanceof Date) {
    return `${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(
      value.getSeconds(),
    )}`;
  }
  const asString = String(value);
  // HH:MM (accepted on create, echoed back before the DB round-trip) -> HH:MM:SS
  const match = asString.match(/(\d{2}:\d{2})(:\d{2})?/);
  return match ? `${match[1]}${match[2] ?? ':00'}` : asString.slice(0, 8);
}
