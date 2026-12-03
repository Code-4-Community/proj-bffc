import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Request } from 'express';

import { IS_PUBLIC_KEY } from '../aws/cognito/cognito.decorator';
import { CognitoService } from '../aws/cognito/cognito.service';
import { CognitoJWTGuard } from '../aws/cognito/cognito.guard';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { ROLES_KEY } from '../aws/cognito/roles.decorator';
import { UserType } from '../entities/user.entity';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { AnnouncementResponseDto } from './dto/announcement-response.dto';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { CreatedAnnouncementResponseDto } from './dto/created-announcement-response.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

// jwks-rsa pulls in an ESM-only dependency; the 401 test never fetches keys.
jest.mock('jwks-rsa', () => jest.fn(() => ({ getSigningKey: jest.fn() })));

describe('AnnouncementsController', () => {
  let controller: AnnouncementsController;
  let mockService: {
    findAllBySiteId: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  let mockCognito: { getUser: jest.Mock };

  const siteId = '1a3cc442-d41f-421d-af8e-311781e6c033';
  const sample: AnnouncementResponseDto[] = [
    {
      id: 'ann-1',
      content: 'Paw paws are ripe — come pick this weekend.',
      date: '2026-10-12',
      author: { id: 'steward-id', name: 'Jamie Chen' },
    },
  ];

  beforeEach(async () => {
    mockService = {
      findAllBySiteId: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    };
    mockCognito = { getUser: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnnouncementsController],
      providers: [
        { provide: AnnouncementsService, useValue: mockService },
        { provide: CognitoService, useValue: mockCognito },
      ],
    }).compile();

    controller = module.get(AnnouncementsController);
  });

  describe('getAnnouncementsBySite', () => {
    it('marks GET /announcement/:site_id as @Public()', () => {
      const isPublic = Reflect.getMetadata(
        IS_PUBLIC_KEY,
        AnnouncementsController.prototype.getAnnouncementsBySite,
      );
      expect(isPublic).toBe(true);
    });

    it('forwards site_id and returns the service result', async () => {
      mockService.findAllBySiteId.mockResolvedValue(sample);

      await expect(controller.getAnnouncementsBySite(siteId)).resolves.toEqual(
        sample,
      );
      expect(mockService.findAllBySiteId).toHaveBeenCalledWith(siteId);
    });

    it('returns an empty array when the site has no announcements', async () => {
      mockService.findAllBySiteId.mockResolvedValue([]);

      await expect(controller.getAnnouncementsBySite(siteId)).resolves.toEqual(
        [],
      );
    });

    it('propagates NotFoundException when the site does not exist', async () => {
      mockService.findAllBySiteId.mockRejectedValue(
        new NotFoundException('Site not found'),
      );

      await expect(
        controller.getAnnouncementsBySite(
          '00000000-0000-0000-0000-000000000000',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createAnnouncement', () => {
    const dto: CreateAnnouncementDto = {
      siteId,
      body: 'Volunteer workday this Saturday at 10am.',
    };
    const created: CreatedAnnouncementResponseDto = {
      id: 'new-ann-id',
      siteId,
      body: 'Volunteer workday this Saturday at 10am.',
      createdAt: '2026-11-28',
      authorId: 'steward-id',
    };

    it('passes the body and the caller from the request to the service', async () => {
      const caller = { sub: 'steward-sub', 'cognito:groups': ['stewards'] };
      const req = { user: caller } as unknown as Request;
      mockCognito.getUser.mockReturnValue(caller);
      mockService.create.mockResolvedValue(created);

      const result = await controller.createAnnouncement(dto, req);

      expect(mockCognito.getUser).toHaveBeenCalledWith(req);
      expect(mockService.create).toHaveBeenCalledWith(dto, caller);
      expect(result).toEqual(created);
    });

    it('propagates errors from the service', async () => {
      mockCognito.getUser.mockReturnValue(null);
      mockService.create.mockRejectedValue(
        new NotFoundException('Site not found'),
      );

      await expect(
        controller.createAnnouncement(dto, {} as Request),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateAnnouncement', () => {
    const annId = '7b2e9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
    const dto: UpdateAnnouncementDto = { content: 'Workday moved to Sunday.' };

    it('passes the id, body, and caller to the service', async () => {
      const caller = { sub: 'steward-sub', 'cognito:groups': ['stewards'] };
      const req = { user: caller } as unknown as Request;
      const updated: AnnouncementResponseDto = {
        id: annId,
        content: 'Workday moved to Sunday.',
        date: '2026-11-20',
        author: { id: 'steward-id', name: 'Jamie Chen' },
      };
      mockCognito.getUser.mockReturnValue(caller);
      mockService.update.mockResolvedValue(updated);

      await expect(
        controller.updateAnnouncement(annId, dto, req),
      ).resolves.toEqual(updated);
      expect(mockCognito.getUser).toHaveBeenCalledWith(req);
      expect(mockService.update).toHaveBeenCalledWith(annId, dto, caller);
    });

    it('propagates NotFoundException from the service', async () => {
      mockCognito.getUser.mockReturnValue(null);
      mockService.update.mockRejectedValue(new NotFoundException());

      await expect(
        controller.updateAnnouncement(annId, dto, {} as Request),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a malformed id with 400 (ParseUUIDPipe)', async () => {
      await expect(
        new ParseUUIDPipe().transform('not-a-uuid', { type: 'param' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // Runs the real guards against each protected route's own metadata.
  describe.each([
    ['createAnnouncement', AnnouncementsController.prototype.createAnnouncement],
    ['updateAnnouncement', AnnouncementsController.prototype.updateAnnouncement],
  ])('%s authorization', (_name, handler) => {
    const originalAuthDisabled = process.env.AUTH_DISABLED;

    const contextFor = (request: object): ExecutionContext =>
      ({
        getHandler: () => handler,
        getClass: () => AnnouncementsController,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext);

    beforeEach(() => {
      // RolesGuard skips its check when auth is disabled
      delete process.env.AUTH_DISABLED;
    });

    afterEach(() => {
      if (originalAuthDisabled === undefined) {
        delete process.env.AUTH_DISABLED;
      } else {
        process.env.AUTH_DISABLED = originalAuthDisabled;
      }
    });

    it('is restricted to stewards and admins with RolesGuard, not public', () => {
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
        UserType.ADMIN,
        UserType.STEWARD,
      ]);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(
        RolesGuard,
      );
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    });

    it('returns 401 for a request without a bearer token', async () => {
      const guard = new CognitoJWTGuard(new Reflector());

      await expect(
        guard.canActivate(contextFor({ headers: {} })),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns 403 for a user who is not a steward or admin', () => {
      const guard = new RolesGuard(new Reflector());

      expect(() =>
        guard.canActivate(
          contextFor({ user: { 'cognito:groups': ['volunteers'] } }),
        ),
      ).toThrow(ForbiddenException);
    });

    it('returns 403 for a user with no groups', () => {
      const guard = new RolesGuard(new Reflector());

      expect(() =>
        guard.canActivate(contextFor({ user: { sub: 'sub-1' } })),
      ).toThrow(ForbiddenException);
    });

    it.each([['stewards'], ['admins']])('allows a user in %s', (group) => {
      const guard = new RolesGuard(new Reflector());

      expect(
        guard.canActivate(contextFor({ user: { 'cognito:groups': [group] } })),
      ).toBe(true);
    });
  });
});