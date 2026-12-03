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
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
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

// Shared by the create and update suites
const STEWARD_SUB = 'steward-sub';
const ADMIN_SUB = 'admin-sub';

const stewardUser = { ...steward, cognitoSub: STEWARD_SUB } as User;
const adminUser = {
  id: 'admin-uuid',
  name: 'Alex Rivera',
  email: 'alex@example.com',
  type: UserType.ADMIN,
  cognitoSub: ADMIN_SUB,
} as User;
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
  sub: ADMIN_SUB,
  'cognito:groups': ['admins'],
} as AccessTokenPayload;

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let announcementRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let siteRepo: { exists: jest.Mock; findOne: jest.Mock };
  let userRepo: { findOne: jest.Mock };

  beforeEach(async () => {
    announcementRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      // New entities get an id like the DB would; existing ones keep theirs
      save: jest.fn(async (entity) => ({ id: 'new-ann-id', ...entity })),
    };
    siteRepo = {
      exists: jest.fn().mockResolvedValue(true),
      findOne: jest.fn(),
    };
    userRepo = { findOne: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnouncementsService,
        {
          provide: getRepositoryToken(Announcement),
          useValue: announcementRepo,
        },
        { provide: getRepositoryToken(Site), useValue: siteRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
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

  describe('create', () => {
    const dto: CreateAnnouncementDto = {
      siteId: SITE_ID,
      body: '  Volunteer workday this Saturday at 10am.  ',
    };

    // The site belongs to stewardUser
    const ownedSite = { id: SITE_ID, steward: stewardUser } as Site;

    beforeEach(() => {
      // 10am in Boston on Nov 28
      jest.useFakeTimers().setSystemTime(new Date('2026-11-28T15:00:00Z'));
      siteRepo.findOne.mockResolvedValue(ownedSite);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('lets a steward post to their own site and returns the ticket fields', async () => {
      userRepo.findOne.mockResolvedValue(stewardUser);

      const result = await service.create(dto, stewardCaller);

      expect(result).toEqual({
        id: 'new-ann-id',
        siteId: SITE_ID,
        body: 'Volunteer workday this Saturday at 10am.',
        createdAt: '2026-11-28',
        authorId: stewardUser.id,
      });
      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { cognitoSub: STEWARD_SUB },
      });
    });

    it('saves the trimmed body, today’s date, the site, and the author', async () => {
      userRepo.findOne.mockResolvedValue(stewardUser);

      await service.create(dto, stewardCaller);

      expect(announcementRepo.create).toHaveBeenCalledWith({
        info: 'Volunteer workday this Saturday at 10am.',
        date: '2026-11-28',
        site: ownedSite,
        steward: stewardUser,
      });
      expect(announcementRepo.save).toHaveBeenCalledTimes(1);
    });

    it('dates a late-night post with the Boston date, not the UTC date', async () => {
      // 10:30pm Nov 28 in Boston is already Nov 29 in UTC
      jest.setSystemTime(new Date('2026-11-29T03:30:00Z'));
      userRepo.findOne.mockResolvedValue(stewardUser);

      const result = await service.create(dto, stewardCaller);

      expect(result.createdAt).toBe('2026-11-28');
    });

    it('lets an admin post to any site', async () => {
      siteRepo.findOne.mockResolvedValue({
        id: SITE_ID,
        steward: otherSteward,
      } as Site);
      userRepo.findOne.mockResolvedValue(adminUser);

      const result = await service.create(dto, adminCaller);

      expect(result.authorId).toBe(adminUser.id);
      expect(announcementRepo.save).toHaveBeenCalled();
    });

    it('lets an admin post to a site with no steward', async () => {
      siteRepo.findOne.mockResolvedValue({
        id: SITE_ID,
        steward: null,
      } as unknown as Site);
      userRepo.findOne.mockResolvedValue(adminUser);

      await expect(service.create(dto, adminCaller)).resolves.toBeDefined();
    });

    it('throws NotFoundException when the site does not exist', async () => {
      siteRepo.findOne.mockResolvedValue(null);

      await expect(service.create(dto, stewardCaller)).rejects.toThrow(
        NotFoundException,
      );
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when a steward posts to another steward’s site', async () => {
      siteRepo.findOne.mockResolvedValue({
        id: SITE_ID,
        steward: otherSteward,
      } as Site);
      userRepo.findOne.mockResolvedValue(stewardUser);

      await expect(service.create(dto, stewardCaller)).rejects.toThrow(
        ForbiddenException,
      );
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when a steward posts to a site with no steward', async () => {
      siteRepo.findOne.mockResolvedValue({
        id: SITE_ID,
        steward: null,
      } as unknown as Site);
      userRepo.findOne.mockResolvedValue(stewardUser);

      await expect(service.create(dto, stewardCaller)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ForbiddenException when no user account is linked to the login', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.create(dto, stewardCaller)).rejects.toThrow(
        ForbiddenException,
      );
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when there is no caller (auth disabled)', async () => {
      await expect(service.create(dto, null)).rejects.toThrow(
        ForbiddenException,
      );
      expect(userRepo.findOne).not.toHaveBeenCalled();
      expect(announcementRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const ANN_ID = 'ann-uuid';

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