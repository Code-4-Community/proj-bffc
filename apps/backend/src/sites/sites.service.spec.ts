import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { SitesService } from './sites.service';
import { Address } from '../entities/address.entity';
import { Site, SiteType } from '../entities/site.entity';
import { UserType } from '../entities/user.entity';
import { UpdateSiteDto } from './dto/update-site.dto';

describe('SitesService', () => {
  let service: SitesService;
  let mockRepo: { findOne: jest.Mock };
  let mockManager: {
    findOne: jest.Mock;
    update: jest.Mock;
    insert: jest.Mock;
  };
  let mockDataSource: { transaction: jest.Mock };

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

  const buildModule = () =>
    Test.createTestingModule({
      providers: [
        SitesService,
        { provide: getRepositoryToken(Site), useValue: mockRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

  beforeEach(async () => {
    process.env.AWS_REGION = 'us-east-2';
    process.env.AWS_MEDIA_BUCKET_NAME = 'test-bucket';

    mockRepo = { findOne: jest.fn() };
    mockManager = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      insert: jest.fn().mockResolvedValue({}),
    };
    // Runs the callback with the mock manager, and rejects if it throws,
    // the same way TypeORM's transaction() does.
    mockDataSource = {
      transaction: jest.fn(async (work) => work(mockManager)),
    };

    const module: TestingModule = await buildModule();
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

      const moduleWithNoBucket: TestingModule = await buildModule();

      const serviceNoBucket =
        moduleWithNoBucket.get<SitesService>(SitesService);
      mockRepo.findOne.mockResolvedValue(mockSite);

      const result = await serviceNoBucket.findOne(mockSite.id!);

      expect(result.images[0].url).toBe('sites/test/img.jpg');
    });
  });

  describe('update', () => {
    const SITE_ID = mockSite.id!;

    const existingSite = (address: Address | null = mockSite.address!) =>
      ({ ...mockSite, address } as Site);

    beforeEach(() => {
      mockManager.findOne.mockResolvedValue(existingSite());
      // The reload after the transaction commits
      mockRepo.findOne.mockResolvedValue(mockSite);
    });

    it('updates site fields only and leaves the address alone', async () => {
      await service.update(SITE_ID, { name: '  Egleston Orchard  ' });

      expect(mockManager.update).toHaveBeenCalledTimes(1);
      expect(mockManager.update).toHaveBeenCalledWith(
        Site,
        { id: SITE_ID },
        { name: 'Egleston Orchard' },
      );
      expect(mockManager.insert).not.toHaveBeenCalled();
    });

    it('updates only the provided address fields', async () => {
      await service.update(SITE_ID, { address: { zip: '02119' } });

      expect(mockManager.update).toHaveBeenCalledTimes(1);
      expect(mockManager.update).toHaveBeenCalledWith(
        Address,
        { id: 'addr-uuid' },
        { zip: '02119' },
      );
    });

    it('updates site and address fields together in one transaction', async () => {
      await service.update(SITE_ID, {
        type: SiteType.EMERGING_COALITION,
        hoursOpen: 'Dawn to dusk',
        address: { street: '200 Washington St', state: 'ma' },
      });

      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockManager.update).toHaveBeenCalledWith(
        Site,
        { id: SITE_ID },
        { type: SiteType.EMERGING_COALITION, hoursOpen: 'Dawn to dusk' },
      );
      expect(mockManager.update).toHaveBeenCalledWith(
        Address,
        { id: 'addr-uuid' },
        { street: '200 Washington St', state: 'MA' },
      );
    });

    it('stores coordinates as a GeoJSON point in [longitude, latitude] order', async () => {
      await service.update(SITE_ID, {
        address: { latitude: 42.31, longitude: -71.1 },
      });

      expect(mockManager.update).toHaveBeenCalledWith(
        Address,
        { id: 'addr-uuid' },
        { location: { type: 'Point', coordinates: [-71.1, 42.31] } },
      );
    });

    it('throws BadRequestException when only one coordinate is sent', async () => {
      await expect(
        service.update(SITE_ID, { address: { latitude: 42.31 } }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('returns the reloaded site', async () => {
      const result = await service.update(SITE_ID, { name: 'New name' });

      expect(mockRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: SITE_ID } }),
      );
      expect(result.id).toBe(SITE_ID);
      expect(result.address?.zip).toBe('02130');
    });

    it.each([
      ['an empty body', {}],
      ['an empty address', { address: {} }],
    ])(
      'throws BadRequestException for %s without opening a transaction',
      async (_label, dto) => {
        await expect(
          service.update(SITE_ID, dto as UpdateSiteDto),
        ).rejects.toThrow(BadRequestException);
        expect(mockDataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('throws NotFoundException when the site does not exist', async () => {
      mockManager.findOne.mockResolvedValue(null);

      await expect(
        service.update(SITE_ID, { name: 'New name' }),
      ).rejects.toThrow(NotFoundException);
      expect(mockManager.update).not.toHaveBeenCalled();
      expect(mockRepo.findOne).not.toHaveBeenCalled();
    });

    it('rolls back by propagating the error when the address write fails', async () => {
      const failure = new Error('address write failed');
      mockManager.update
        .mockResolvedValueOnce({ affected: 1 }) // site row
        .mockRejectedValueOnce(failure); // address row

      await expect(
        service.update(SITE_ID, {
          name: 'New name',
          address: { zip: '02119' },
        }),
      ).rejects.toThrow(failure);

      // Both writes ran inside the same transaction callback, and the error
      // escaped it, which is what makes TypeORM roll back the site write.
      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockManager.update).toHaveBeenCalledTimes(2);
      expect(mockRepo.findOne).not.toHaveBeenCalled();
    });

    it('creates an address when the site has none and a full address is sent', async () => {
      mockManager.findOne.mockResolvedValue(existingSite(null));

      await service.update(SITE_ID, {
        address: {
          street: '1 Main St',
          city: 'Boston',
          state: 'MA',
          zip: '02130',
          latitude: 42.31,
          longitude: -71.1,
        },
      });

      expect(mockManager.insert).toHaveBeenCalledWith(Address, {
        street: '1 Main St',
        city: 'Boston',
        state: 'MA',
        zip: '02130',
        location: { type: 'Point', coordinates: [-71.1, 42.31] },
        site: { id: SITE_ID },
      });
    });

    it('throws BadRequestException when the site has no address and the address is partial', async () => {
      mockManager.findOne.mockResolvedValue(existingSite(null));

      await expect(
        service.update(SITE_ID, { address: { zip: '02119' } }),
      ).rejects.toThrow(/Missing: street, city, state, latitude\/longitude/);
      expect(mockManager.insert).not.toHaveBeenCalled();
    });
  });
});
