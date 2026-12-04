import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

import {
  RecurrenceFrequency,
  RecurringEvent,
} from '../entities/recurring-event.entity';
import { Site } from '../entities/site.entity';
import { User } from '../entities/user.entity';
import {
  makeAdminCaller,
  makeCaller,
  OTHER_STEWARD_SUB,
  STEWARD_SUB,
} from '../testing/token.fixtures';
import { RecurringEventService } from './recurring-event.service';
import { SortOrder } from './dto/recurring-event-query.dto';
import { CreateRecurringEventDto } from './dto/create-recurring-event.dto';

const SITE_ID = '1a3cc442-d41f-421d-af8e-311781e6c033';

const site = {
  id: SITE_ID,
  name: 'Forest Hills Community Garden',
} as Site;

function recurringEvent(
  overrides: Partial<RecurringEvent> & {
    id: string;
    startDate: string;
    startTime: string;
  },
): RecurringEvent {
  return {
    name: 'Fall Harvest Festival',
    description: 'Join us for the annual harvest celebration',
    place: 'Main Garden Area',
    site,
    ...overrides,
  } as RecurringEvent;
}

describe('RecurringEventService', () => {
  let service: RecurringEventService;
  let recurringEventRepo: {
    findAndCount: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let siteRepo: { exists: jest.Mock; findOne: jest.Mock };

  beforeEach(async () => {
    recurringEventRepo = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      // create returns the entity; save assigns an id like the DB would
      create: jest.fn((fields) => ({ ...fields })),
      save: jest.fn(async (entity) => ({ id: 'new-event-id', ...entity })),
    };
    siteRepo = {
      exists: jest.fn().mockResolvedValue(true),
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecurringEventService,
        {
          provide: getRepositoryToken(RecurringEvent),
          useValue: recurringEventRepo,
        },
        { provide: getRepositoryToken(Site), useValue: siteRepo },
      ],
    }).compile();

    service = module.get(RecurringEventService);
  });

  describe('findAllBySiteId', () => {
    it('throws NotFoundException when the site does not exist', async () => {
      siteRepo.exists.mockResolvedValue(false);

      await expect(service.findAllBySiteId(SITE_ID, {})).rejects.toThrow(
        NotFoundException,
      );
      expect(recurringEventRepo.findAndCount).not.toHaveBeenCalled();
    });

    it('returns empty data array when the site has no events', async () => {
      recurringEventRepo.findAndCount.mockResolvedValue([[], 0]);

      const result = await service.findAllBySiteId(SITE_ID, {});

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
      expect(siteRepo.exists).toHaveBeenCalledWith({ where: { id: SITE_ID } });
    });

    it('maps event fields to response DTO', async () => {
      recurringEventRepo.findAndCount.mockResolvedValue([
        [
          recurringEvent({
            id: 'event-1',
            startDate: '2026-10-25',
            startTime: '14:00:00',
            name: 'Fall Harvest Festival',
            description: 'Join us for the annual harvest celebration',
            place: 'Main Garden Area',
          }),
        ],
        1,
      ]);

      const result = await service.findAllBySiteId(SITE_ID, {});

      expect(result.data[0]).toEqual({
        id: 'event-1',
        site: { id: SITE_ID, name: 'Forest Hills Community Garden' },
        name: 'Fall Harvest Festival',
        date: '2026-10-25',
        time: '14:00:00',
        description: 'Join us for the annual harvest celebration',
        place: 'Main Garden Area',
      });
    });

    it('returns pagination metadata correctly', async () => {
      recurringEventRepo.findAndCount.mockResolvedValue([
        [
          recurringEvent({
            id: 'event-1',
            startDate: '2026-10-25',
            startTime: '14:00:00',
          }),
        ],
        25,
      ]);

      const result = await service.findAllBySiteId(SITE_ID, {
        page: 2,
        limit: 5,
      });

      expect(result.total).toBe(25);
      expect(result.page).toBe(2);
      expect(result.limit).toBe(5);
    });

    it('queries events with default ascending order', async () => {
      await service.findAllBySiteId(SITE_ID, {});

      expect(recurringEventRepo.findAndCount).toHaveBeenCalledWith({
        where: { site: { id: SITE_ID } },
        relations: { site: true },
        order: { startDate: 'ASC', startTime: 'ASC', id: 'ASC' },
        skip: 0,
        take: 10,
      });
    });

    it('queries events with descending order when specified', async () => {
      await service.findAllBySiteId(SITE_ID, { order: SortOrder.DESC });

      expect(recurringEventRepo.findAndCount).toHaveBeenCalledWith({
        where: { site: { id: SITE_ID } },
        relations: { site: true },
        order: { startDate: 'DESC', startTime: 'DESC', id: 'ASC' },
        skip: 0,
        take: 10,
      });
    });

    it('applies pagination parameters', async () => {
      await service.findAllBySiteId(SITE_ID, { page: 2, limit: 5 });

      expect(recurringEventRepo.findAndCount).toHaveBeenCalledWith({
        where: { site: { id: SITE_ID } },
        relations: { site: true },
        order: { startDate: 'ASC', startTime: 'ASC', id: 'ASC' },
        skip: 5,
        take: 5,
      });
    });

    it('normalizes TypeORM Date objects into expected formats', async () => {
      recurringEventRepo.findAndCount.mockResolvedValue([
        [
          recurringEvent({
            id: 'date-obj',
            startDate: new Date(2026, 9, 25) as unknown as string,
            startTime: new Date(1970, 0, 1, 14, 30, 0) as unknown as string,
          }),
        ],
        1,
      ]);

      const result = await service.findAllBySiteId(SITE_ID, {});
      expect(result.data[0].date).toBe('2026-10-25');
      expect(result.data[0].time).toBe('14:30:00');
    });
  });

  describe('createRecurringEvent', () => {
    const ownedSite = {
      id: SITE_ID,
      name: 'Forest Hills Community Garden',
      steward: { cognitoSub: STEWARD_SUB } as User,
    } as Site;

    const dto: CreateRecurringEventDto = {
      site_id: SITE_ID,
      name: 'Saturday Workday',
      description: 'Weeding, mulching and watering',
      place: 'Main Garden Area',
      startDate: '2026-12-05',
      startTime: '09:00:00',
      endTime: '12:00:00',
      frequency: RecurrenceFrequency.WEEKLY,
      endDate: '2027-05-29',
    };

    const steward = makeCaller(); // sub = STEWARD_SUB
    const admin = makeAdminCaller();

    beforeEach(() => {
      siteRepo.findOne.mockResolvedValue(ownedSite);
    });

    it("creates a steward's event on their own site and returns it with the recurrence rule", async () => {
      const result = await service.createRecurringEvent(dto, steward);

      expect(siteRepo.findOne).toHaveBeenCalledWith({
        where: { id: SITE_ID },
        relations: { steward: true },
      });
      expect(recurringEventRepo.create).toHaveBeenCalledWith({
        site: ownedSite,
        name: dto.name,
        description: dto.description,
        place: dto.place,
        startDate: dto.startDate,
        startTime: dto.startTime,
        endTime: dto.endTime,
        frequency: dto.frequency,
        endDate: dto.endDate,
        flyerS3Key: undefined,
      });
      expect(recurringEventRepo.save).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        id: 'new-event-id',
        site: { id: SITE_ID, name: 'Forest Hills Community Garden' },
        name: 'Saturday Workday',
        date: '2026-12-05',
        time: '09:00:00',
        endTime: '12:00:00',
        description: 'Weeding, mulching and watering',
        place: 'Main Garden Area',
        frequency: RecurrenceFrequency.WEEKLY,
        endDate: '2027-05-29',
      });
    });

    it.each(Object.values(RecurrenceFrequency))(
      'saves and returns the %s frequency',
      async (frequency) => {
        const result = await service.createRecurringEvent(
          { ...dto, frequency },
          steward,
        );

        expect(recurringEventRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ frequency }),
        );
        expect(result.frequency).toBe(frequency);
      },
    );

    it('includes flyerS3Key and pads HH:MM times to HH:MM:SS', async () => {
      const result = await service.createRecurringEvent(
        {
          ...dto,
          startTime: '09:00',
          endTime: '11:30',
          flyerS3Key: 'flyers/workday.png',
        },
        steward,
      );

      expect(result.flyerS3Key).toBe('flyers/workday.png');
      expect(result.time).toBe('09:00:00');
      expect(result.endTime).toBe('11:30:00');
    });

    it('lets an admin create an event on any site', async () => {
      siteRepo.findOne.mockResolvedValue({
        ...ownedSite,
        steward: { cognitoSub: OTHER_STEWARD_SUB } as User,
      });

      await expect(
        service.createRecurringEvent(dto, admin),
      ).resolves.toMatchObject({ id: 'new-event-id' });
      expect(recurringEventRepo.save).toHaveBeenCalledTimes(1);
    });

    it('skips the ownership check when auth is disabled (no caller)', async () => {
      siteRepo.findOne.mockResolvedValue({
        ...ownedSite,
        steward: { cognitoSub: OTHER_STEWARD_SUB } as User,
      });

      await expect(
        service.createRecurringEvent(dto, null),
      ).resolves.toMatchObject({ id: 'new-event-id' });
    });

    it('throws NotFoundException when the site does not exist, and saves nothing', async () => {
      siteRepo.findOne.mockResolvedValue(null);

      await expect(service.createRecurringEvent(dto, admin)).rejects.toThrow(
        new NotFoundException(`Site ${SITE_ID} not found`),
      );
      expect(recurringEventRepo.save).not.toHaveBeenCalled();
    });

    it("throws ForbiddenException when a steward targets another steward's site", async () => {
      siteRepo.findOne.mockResolvedValue({
        ...ownedSite,
        steward: { cognitoSub: OTHER_STEWARD_SUB } as User,
      });

      await expect(service.createRecurringEvent(dto, steward)).rejects.toThrow(
        new ForbiddenException(
          'Stewards can only create recurring events for their own site',
        ),
      );
      expect(recurringEventRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when the site steward has no cognitoSub yet', async () => {
      siteRepo.findOne.mockResolvedValue({
        ...ownedSite,
        steward: { cognitoSub: null } as User,
      });

      await expect(service.createRecurringEvent(dto, steward)).rejects.toThrow(
        ForbiddenException,
      );
      expect(recurringEventRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when the site has no steward', async () => {
      siteRepo.findOne.mockResolvedValue({
        id: SITE_ID,
        name: 'Unassigned',
      } as Site);

      await expect(service.createRecurringEvent(dto, steward)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
