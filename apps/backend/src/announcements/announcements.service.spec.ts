import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { AccessTokenPayload } from '../aws/cognito/cognito.types';
import { Announcement } from '../entities/announcement.entity';
import { Site } from '../entities/site.entity';
import { User, UserType } from '../entities/user.entity';
import { AnnouncementsService } from './announcements.service';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

const SITE_ID = '1a3cc442-d41f-421d-af8e-311781e6c033';

const steward = {
  id: 'steward-uuid',
  name: 'Jamie Chen',
  email: 'jamie@example.com',
  type: UserType.STEWARD,
} as User;

function announcement(
  overrides: Partial<Announcement> & { id: string; date: string },
): Announcement {
  return {
    info: 'Announcement body',
    steward,
    site: { id: SITE_ID } as Site,
    ...overrides,
  } as Announcement;
}

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let announcementRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let siteRepo: { exists: jest.Mock };

  beforeEach(async () => {
    announcementRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(async (entity) => entity),
    };
    siteRepo = { exists: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnouncementsService,
        {
          provide: getRepositoryToken(Announcement),
          useValue: announcementRepo,
        },
        { provide: getRepositoryToken(Site), useValue: siteRepo },
      ],
    }).compile();

    service = module.get(AnnouncementsService);
  });

  describe('findAllBySiteId', () => {
    it('throws NotFoundException when the site does not exist', async () => {
      siteRepo.exists.mockResolvedValue(false);

      await expect(service.findAllBySiteId(SITE_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(announcementRepo.find).not.toHaveBeenCalled();
    });

    it('returns an empty array when the site has no announcements', async () => {
      announcementRepo.find.mockResolvedValue([]);

      await expect(service.findAllBySiteId(SITE_ID)).resolves.toEqual([]);
      expect(siteRepo.exists).toHaveBeenCalledWith({ where: { id: SITE_ID } });
    });

    it('maps content, date, and author without exposing steward email', async () => {
      announcementRepo.find.mockResolvedValue([
        announcement({
          id: 'ann-ripe',
          date: '2026-10-12',
          info: 'Paw paws are ripe — come pick this weekend.',
        }),
      ]);

      const [result] = await service.findAllBySiteId(SITE_ID);

      expect(result).toEqual({
        id: 'ann-ripe',
        content: 'Paw paws are ripe — come pick this weekend.',
        date: '2026-10-12',
        author: { id: steward.id, name: steward.name },
      });
      expect(result.author).not.toHaveProperty('email');
    });

    it('queries announcements for the site newest-first', async () => {
      await service.findAllBySiteId(SITE_ID);

      expect(announcementRepo.find).toHaveBeenCalledWith({
        where: { site: { id: SITE_ID } },
        relations: { steward: true },
        order: { date: 'DESC', id: 'DESC' },
      });
    });

    it('returns announcements in most-recent-first order', async () => {
      announcementRepo.find.mockResolvedValue([
        announcement({
          id: 'newer',
          date: '2026-10-12',
          info: 'Paw paws are ripe — come pick this weekend.',
        }),
        announcement({
          id: 'older',
          date: '2026-09-20',
          info: 'Path repairs scheduled for next week — expect partial closures.',
        }),
      ]);

      const results = await service.findAllBySiteId(SITE_ID);
      expect(results.map((row) => row.id)).toEqual(['newer', 'older']);
    });

    it('normalizes TypeORM Date objects into YYYY-MM-DD', async () => {
      announcementRepo.find.mockResolvedValue([
        announcement({
          id: 'date-obj',
          date: new Date(2026, 9, 12) as unknown as string,
        }),
      ]);

      const [result] = await service.findAllBySiteId(SITE_ID);
      expect(result.date).toBe('2026-10-12');
    });
  });

  describe('update', () => {
    const ANN_ID = 'ann-uuid';
    const STEWARD_SUB = 'steward-sub';

    const stewardUser = { ...steward, cognitoSub: STEWARD_SUB } as User;
    const otherSteward = {
      id: 'other-steward-uuid',
      name: 'Sam Lee',
      email: 'sam@example.com',
      type: UserType.STEWARD,
      cognitoSub: 'other-steward-sub',
    } as User;

    const stewardCaller = {
      sub: STEWARD_SUB,
      'cognito:groups': ['stewards'],
    } as AccessTokenPayload;
    const adminCaller = {
      sub: 'admin-sub',
      'cognito:groups': ['admins'],
    } as AccessTokenPayload;

    // A fresh object each call, because update() mutates the loaded entity
    const existing = (siteSteward: User | null = stewardUser) =>
      announcement({
        id: ANN_ID,
        date: '2026-11-20',
        info: 'Original text',
        site: { id: SITE_ID, steward: siteSteward } as unknown as Site,
      });

    it('updates a single field and leaves the others unchanged', async () => {
      announcementRepo.findOne.mockResolvedValue(existing());

      const result = await service.update(
        ANN_ID,
        { content: '  Workday moved to Sunday.  ' },
        stewardCaller,
      );

      expect(result).toEqual({
        id: ANN_ID,
        content: 'Workday moved to Sunday.',
        date: '2026-11-20',
        author: { id: steward.id, name: steward.name },
      });
      expect(announcementRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          info: 'Workday moved to Sunday.',
          date: '2026-11-20',
        }),
      );
    });

    it('updates multiple fields at once', async () => {
      announcementRepo.findOne.mockResolvedValue(existing());

      const result = await service.update(
        ANN_ID,
        { content: 'New text', date: '2026-11-28' },
        stewardCaller,
      );

      expect(result.content).toBe('New text');
      expect(result.date).toBe('2026-11-28');
    });

    it('loads the announcement with its site steward and author', async () => {
      announcementRepo.findOne.mockResolvedValue(existing());

      await service.update(ANN_ID, { content: 'x' }, stewardCaller);

      expect(announcementRepo.findOne).toHaveBeenCalledWith({
        where: { id: ANN_ID },
        relations: { site: { steward: true }, steward: true },
      });
    });

    it('throws BadRequestException for an empty body without querying', async () => {
      await expect(
        service.update(ANN_ID, {} as UpdateAnnouncementDto, stewardCaller),
      ).rejects.toThrow(BadRequestException);
      expect(announcementRepo.findOne).not.toHaveBeenCalled();
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the announcement does not exist', async () => {
      announcementRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update(ANN_ID, { content: 'x' }, stewardCaller),
      ).rejects.toThrow(NotFoundException);
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when a steward edits another site’s announcement', async () => {
      announcementRepo.findOne.mockResolvedValue(existing(otherSteward));

      await expect(
        service.update(ANN_ID, { content: 'x' }, stewardCaller),
      ).rejects.toThrow(ForbiddenException);
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when a steward edits on a site with no steward', async () => {
      announcementRepo.findOne.mockResolvedValue(existing(null));

      await expect(
        service.update(ANN_ID, { content: 'x' }, stewardCaller),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lets an admin edit an announcement on any site', async () => {
      announcementRepo.findOne.mockResolvedValue(existing(otherSteward));

      const result = await service.update(
        ANN_ID,
        { content: 'Admin edit' },
        adminCaller,
      );

      expect(result.content).toBe('Admin edit');
    });

    it('skips the ownership check when auth is disabled', async () => {
      announcementRepo.findOne.mockResolvedValue(existing(otherSteward));

      await expect(
        service.update(ANN_ID, { content: 'x' }, null),
      ).resolves.toBeDefined();
    });
  });
});
