import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { SitesService } from './sites.service';
import { Site, SiteType } from '../entities/site.entity';
import { UserType } from '../entities/user.entity';
import { DataSource } from 'typeorm';
import { Address } from '../entities/address.entity';
import { CreateSiteDto } from './dto/create-site.dto';

describe('SitesService', () => {
  let service: SitesService;
  let mockRepo: { findOne: jest.Mock };

  let mockQueryRunner: {
    connect: jest.Mock;
    startTransaction: jest.Mock;
    commitTransaction: jest.Mock;
    rollbackTransaction: jest.Mock;
    release: jest.Mock;
    manager: { create: jest.Mock; save: jest.Mock };
  };
  let mockDataSource: { createQueryRunner: jest.Mock };

  const mockSite: Partial<Site> = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    name: 'Egleston Community Orchard',
    type: SiteType.EXISTING_COALITION,
    history: 'Founded in 2012...',
    accessibility: 'Wheelchair accessible',
    foundingDate: '2012',
    hoursOpen: 'Sunrise to sunset',
    steward: {
      id: 'steward-uuid',
      name: 'Jamie Chen',
      email: 'jamie@example.com',
      type: UserType.STEWARD,
      cognitoSub: null,
      sites: [],
      stewardEvents: [],
      announcements: [],
    },
    address: {
      id: 'addr-uuid',
      street: '196 Washington St',
      city: 'Boston',
      state: 'MA',
      zip: '02130',
      location: { type: 'Point', coordinates: [-71.1097, 42.3092] },
      site: {} as Site,
      geojson: {},
    },
    images: [
      {
        id: 'img-1',
        s3Key: 'sites/test/img.jpg',
        title: null,
        description: null,
        uploadedAt: new Date('2026-01-01T00:00:00Z'),
        uploadedBy: null,
        site: {} as Site,
      },
    ],
    videos: [],
    plants: [
      { id: 'plant-1', plantName: 'Paw Paw', recipes: [], hostSites: [] },
    ],
    partnerOrgs: [
      { id: 'org-1', name: 'Boston Food Forest Coalition', sites: [] },
    ],
  };

  beforeEach(async () => {
    process.env.AWS_REGION = 'us-east-2';
    process.env.AWS_MEDIA_BUCKET_NAME = 'test-bucket';

    mockRepo = { findOne: jest.fn() };

    mockQueryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(),
      },
    };
    mockDataSource = {
      createQueryRunner: jest.fn(() => mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SitesService,
        { provide: getRepositoryToken(Site), useValue: mockRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<SitesService>(SitesService);
  });

  describe('findOne', () => {
    it('should return mapped site DTO for valid ID', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.id).toBe(mockSite.id);
      expect(result.name).toBe(mockSite.name);
      expect(result.type).toBe(mockSite.type);
      expect(result.history).toBe(mockSite.history);
      expect(result.accessibility).toBe(mockSite.accessibility);
      expect(result.foundingDate).toBe('2012');
      expect(result.hoursOpen).toBe('Sunrise to sunset');
    });

    it('should return null for unset foundingDate and hoursOpen', async () => {
      mockRepo.findOne.mockResolvedValue({
        ...mockSite,
        foundingDate: undefined,
        hoursOpen: undefined,
      });

      const result = await service.findOne(mockSite.id!);

      expect(result.foundingDate).toBeNull();
      expect(result.hoursOpen).toBeNull();
    });

    it('should return steward with only id and name', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.steward).toEqual({
        id: 'steward-uuid',
        name: 'Jamie Chen',
      });
      expect('email' in (result.steward as object)).toBe(false);
    });

    it('should throw NotFoundException for non-existent site', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should correctly load required relations', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      await service.findOne(mockSite.id!);

      expect(mockRepo.findOne).toHaveBeenCalledWith({
        where: { id: mockSite.id },
        relations: [
          'steward',
          'address',
          'images',
          'videos',
          'plants',
          'partnerOrgs',
        ],
      });
    });

    it('should NOT load excluded relations (events, announcements, testimonials)', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      await service.findOne(mockSite.id!);

      const callArgs = mockRepo.findOne.mock.calls[0][0];
      expect(callArgs.relations).not.toContain('adminEvents');
      expect(callArgs.relations).not.toContain('stewardEvents');
      expect(callArgs.relations).not.toContain('testimonials');
      expect(callArgs.relations).not.toContain('announcements');
    });

    it('should build correct S3 URLs for images', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.images[0].url).toBe(
        'https://test-bucket.s3.us-east-2.amazonaws.com/sites/test/img.jpg',
      );
    });

    it('should handle site with no images/videos gracefully', async () => {
      const siteNoMedia = { ...mockSite, images: [], videos: [] };
      mockRepo.findOne.mockResolvedValue(siteNoMedia);

      const result = await service.findOne(mockSite.id!);

      expect(result.images).toEqual([]);
      expect(result.videos).toEqual([]);
    });

    it('should handle null address gracefully', async () => {
      const siteNoAddress = { ...mockSite, address: null };
      mockRepo.findOne.mockResolvedValue(siteNoAddress);

      const result = await service.findOne(mockSite.id!);

      expect(result.address).toBeNull();
    });

    it('should handle null steward gracefully', async () => {
      const siteNoSteward = { ...mockSite, steward: null };
      mockRepo.findOne.mockResolvedValue(siteNoSteward);

      const result = await service.findOne(mockSite.id!);

      expect(result.steward).toBeNull();
    });

    it('should map address with location correctly', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.address).toEqual({
        id: 'addr-uuid',
        street: '196 Washington St',
        city: 'Boston',
        state: 'MA',
        zip: '02130',
        location: {
          type: 'Point',
          coordinates: [-71.1097, 42.3092],
        },
      });
    });

    it('should map plant inventory correctly', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.plantInventory).toEqual([
        { id: 'plant-1', plantName: 'Paw Paw' },
      ]);
    });

    it('should map partner orgs correctly', async () => {
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await service.findOne(mockSite.id!);

      expect(result.partnerOrgs).toEqual([
        { id: 'org-1', name: 'Boston Food Forest Coalition' },
      ]);
    });

    it('should fallback to s3Key when bucket is not configured', async () => {
      process.env.AWS_MEDIA_BUCKET_NAME = '';

      const moduleWithNoBucket: TestingModule = await Test.createTestingModule({
        providers: [
          SitesService,
          { provide: getRepositoryToken(Site), useValue: mockRepo },
          { provide: DataSource, useValue: mockDataSource },
        ],
      }).compile();

      const serviceNoBucket =
        moduleWithNoBucket.get<SitesService>(SitesService);
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await serviceNoBucket.findOne(mockSite.id!);

      expect(result.images[0].url).toBe('sites/test/img.jpg');
    });
  });

  describe('create', () => {
    const createDto: CreateSiteDto = {
      name: 'New Orchard',
      type: SiteType.EMERGING_COALITION,
      history: 'Started in 2026',
      accessibility: 'Wheelchair accessible',
      foundingDate: '2026',
      address: {
        street: '1 Test St',
        city: 'Boston',
        state: 'MA',
        zip: '02130',
        latitude: 42.3092,
        longitude: -71.1097,
      },
    };

    it('should create a site and its address and return the mapped DTO', async () => {
      mockQueryRunner.manager.save
        .mockImplementationOnce(async (site) => ({
          ...site,
          id: 'new-site-id',
        }))
        .mockImplementationOnce(async (addr) => ({
          ...addr,
          id: 'new-addr-id',
        }));

      const result = await service.create(createDto);

      expect(result.id).toBe('new-site-id');
      expect(result.name).toBe('New Orchard');
      expect(result.type).toBe(SiteType.EMERGING_COALITION);
      expect(result.hoursOpen).toBeNull();
      expect(result.address).toEqual({
        id: 'new-addr-id',
        street: '1 Test St',
        city: 'Boston',
        state: 'MA',
        zip: '02130',
        location: { type: 'Point', coordinates: [-71.1097, 42.3092] },
      });
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should insert the site before the address and link the address to it', async () => {
      mockQueryRunner.manager.save
        .mockImplementationOnce(async (site) => ({
          ...site,
          id: 'new-site-id',
        }))
        .mockImplementationOnce(async (addr) => ({
          ...addr,
          id: 'new-addr-id',
        }));

      await service.create(createDto);

      expect(mockQueryRunner.manager.create).toHaveBeenNthCalledWith(
        1,
        Site,
        expect.objectContaining({ name: 'New Orchard' }),
      );
      expect(mockQueryRunner.manager.create).toHaveBeenNthCalledWith(
        2,
        Address,
        expect.objectContaining({
          site: expect.objectContaining({ id: 'new-site-id' }),
        }),
      );
    });

    it('should roll back and not insert the address when the site insert fails', async () => {
      mockQueryRunner.manager.save.mockRejectedValueOnce(
        new Error('site insert failed'),
      );

      await expect(service.create(createDto)).rejects.toThrow(
        'site insert failed',
      );

      expect(mockQueryRunner.manager.save).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should roll back when the address insert fails', async () => {
      mockQueryRunner.manager.save
        .mockImplementationOnce(async (site) => ({
          ...site,
          id: 'new-site-id',
        }))
        .mockRejectedValueOnce(new Error('address insert failed'));

      await expect(service.create(createDto)).rejects.toThrow(
        'address insert failed',
      );

      expect(mockQueryRunner.manager.save).toHaveBeenCalledTimes(2);
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });
  });
});
