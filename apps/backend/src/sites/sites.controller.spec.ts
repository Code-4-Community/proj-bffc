import { Test, TestingModule } from '@nestjs/testing';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';
import { SiteType } from '../entities/site.entity';
import { SiteResponseDto } from './dto/site-response.dto';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateSiteDto } from './dto/create-site.dto';
import { Reflector } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CognitoJWTGuard } from '../aws/cognito/cognito.guard';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { ROLES_KEY } from '../aws/cognito/roles.decorator';
import { UserType } from '../entities/user.entity';

// jwks-rsa pulls in an ESM-only dependency; the 401 test never fetches keys.
jest.mock('jwks-rsa', () => jest.fn(() => ({ getSigningKey: jest.fn() })));

describe('SitesController', () => {
  let controller: SitesController;
  let mockService: { findOne: jest.Mock; create: jest.Mock };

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
    mockService = { findOne: jest.fn(), create: jest.fn() };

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

  describe('createSite', () => {
    const createDto: CreateSiteDto = {
      name: 'Test Site',
      type: SiteType.EXISTING_COALITION,
      history: 'Test history',
      accessibility: 'Wheelchair accessible',
      address: {
        street: '123 Main St',
        city: 'Boston',
        state: 'MA',
        zip: '02130',
        latitude: 42.3,
        longitude: -71.1,
      },
    };

    it('should call the service with the DTO and return the created site', async () => {
      mockService.create.mockResolvedValue(mockSiteResponse);

      const result = await controller.createSite(createDto);

      expect(mockService.create).toHaveBeenCalledWith(createDto);
      expect(result).toEqual(mockSiteResponse);
    });

    it('should propagate errors from the service', async () => {
      mockService.create.mockRejectedValue(new Error('insert failed'));

      await expect(controller.createSite(createDto)).rejects.toThrow(
        'insert failed',
      );
    });
  });

  describe('createSite authorization', () => {
    const originalAuthDisabled = process.env.AUTH_DISABLED;

    // Points the guards at the real createSite handler, so these tests
    // read the actual @Roles metadata on the route.
    function contextFor(request: object): ExecutionContext {
      return {
        getHandler: () => SitesController.prototype.createSite,
        getClass: () => SitesController,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext;
    }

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

    it('should be restricted to admins with RolesGuard', () => {
      const handler = SitesController.prototype.createSite;

      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserType.ADMIN]);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(
        RolesGuard,
      );
    });

    it('returns 401 for a request without a bearer token', async () => {
      const guard = new CognitoJWTGuard(new Reflector());

      await expect(
        guard.canActivate(contextFor({ headers: {} })),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns 403 for a steward', () => {
      const guard = new RolesGuard(new Reflector());
      const request = { user: { 'cognito:groups': ['stewards'] } };

      expect(() => guard.canActivate(contextFor(request))).toThrow(
        ForbiddenException,
      );
    });

    it('returns 403 for a user with no groups', () => {
      const guard = new RolesGuard(new Reflector());
      const request = { user: { sub: 'sub-1' } };

      expect(() => guard.canActivate(contextFor(request))).toThrow(
        ForbiddenException,
      );
    });

    it('allows an admin', () => {
      const guard = new RolesGuard(new Reflector());
      const request = { user: { 'cognito:groups': ['admins'] } };

      expect(guard.canActivate(contextFor(request))).toBe(true);
    });
  });
});
