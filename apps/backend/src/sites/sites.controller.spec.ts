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

import { IS_PUBLIC_KEY } from '../aws/cognito/cognito.decorator';
import { CognitoJWTGuard } from '../aws/cognito/cognito.guard';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { ROLES_KEY } from '../aws/cognito/roles.decorator';
import { SiteType } from '../entities/site.entity';
import { UserType } from '../entities/user.entity';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';
import { SiteResponseDto } from './dto/site-response.dto';
import { UpdateSiteDto } from './dto/update-site.dto';

// jwks-rsa pulls in an ESM-only dependency; the 401 test never fetches keys.
jest.mock('jwks-rsa', () => jest.fn(() => ({ getSigningKey: jest.fn() })));

describe('SitesController', () => {
  let controller: SitesController;
  let mockService: { findOne: jest.Mock; update: jest.Mock };

  const mockSiteResponse: SiteResponseDto = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    name: 'Test Site',
    type: SiteType.EXISTING_COALITION,
    history: 'Test history',
    accessibility: 'Wheelchair accessible',
    foundingDate: '2012',
    hoursOpen: 'Sunrise to sunset',
    address: {
      id: 'addr-id',
      street: '123 Main St',
      city: 'Boston',
      state: 'MA',
      zip: '02130',
      location: { type: 'Point', coordinates: [-71.1, 42.3] },
    },
    steward: { id: 'steward-id', name: 'Jane Doe' },
    images: [
      { id: 'img-1', url: 'https://bucket.s3.us-east-2.amazonaws.com/img.jpg' },
    ],
    videos: [],
    plantInventory: [{ id: 'plant-1', plantName: 'Oak' }],
    partnerOrgs: [],
  };

  beforeEach(async () => {
    mockService = { findOne: jest.fn(), update: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SitesController],
      providers: [{ provide: SitesService, useValue: mockService }],
    }).compile();

    controller = module.get<SitesController>(SitesController);
  });

  describe('getSite', () => {
    it('should return site details for valid ID', async () => {
      mockService.findOne.mockResolvedValue(mockSiteResponse);

      const result = await controller.getSite(mockSiteResponse.id);

      expect(mockService.findOne).toHaveBeenCalledWith(mockSiteResponse.id);
      expect(result).toEqual(mockSiteResponse);
    });

    it('should propagate NotFoundException from service', async () => {
      mockService.findOne.mockRejectedValue(
        new NotFoundException('Site not found'),
      );

      await expect(
        controller.getSite('00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should call service with correct ID', async () => {
      const testId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      mockService.findOne.mockResolvedValue(mockSiteResponse);

      await controller.getSite(testId);

      expect(mockService.findOne).toHaveBeenCalledWith(testId);
    });
  });

  describe('updateSite', () => {
    const dto: UpdateSiteDto = {
      name: 'Updated Site',
      address: { zip: '02119' },
    };

    it('passes the id and body to the service and returns the updated site', async () => {
      const updated = { ...mockSiteResponse, name: 'Updated Site' };
      mockService.update.mockResolvedValue(updated);

      await expect(
        controller.updateSite(mockSiteResponse.id, dto),
      ).resolves.toEqual(updated);
      expect(mockService.update).toHaveBeenCalledWith(mockSiteResponse.id, dto);
    });

    it('propagates NotFoundException from the service', async () => {
      mockService.update.mockRejectedValue(new NotFoundException());

      await expect(
        controller.updateSite('00000000-0000-0000-0000-000000000000', dto),
      ).rejects.toThrow(NotFoundException);
    });

    it('propagates BadRequestException from the service', async () => {
      mockService.update.mockRejectedValue(new BadRequestException());

      await expect(
        controller.updateSite(mockSiteResponse.id, {} as UpdateSiteDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a malformed id with 400 (ParseUUIDPipe)', async () => {
      await expect(
        new ParseUUIDPipe().transform('not-a-uuid', { type: 'param' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateSite authorization', () => {
    const originalAuthDisabled = process.env.AUTH_DISABLED;
    const handler = SitesController.prototype.updateSite;

    // Points the guards at the real handler, so these tests read the
    // actual @Roles metadata on the route.
    const contextFor = (request: object): ExecutionContext =>
      ({
        getHandler: () => handler,
        getClass: () => SitesController,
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

    it('is restricted to admins with RolesGuard', () => {
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserType.ADMIN]);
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

    it('returns 403 for a steward', () => {
      const guard = new RolesGuard(new Reflector());

      expect(() =>
        guard.canActivate(
          contextFor({ user: { 'cognito:groups': ['stewards'] } }),
        ),
      ).toThrow(ForbiddenException);
    });

    it('allows an admin', () => {
      const guard = new RolesGuard(new Reflector());

      expect(
        guard.canActivate(
          contextFor({ user: { 'cognito:groups': ['admins'] } }),
        ),
      ).toBe(true);
    });
  });
});
