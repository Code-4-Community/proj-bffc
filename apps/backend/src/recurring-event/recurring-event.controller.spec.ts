import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

import { IS_PUBLIC_KEY } from '../aws/cognito/cognito.decorator';
import { CognitoJWTGuard } from '../aws/cognito/cognito.guard';
import { CognitoService } from '../aws/cognito/cognito.service';
import { ROLES_KEY } from '../aws/cognito/roles.decorator';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { RecurrenceFrequency } from '../entities/recurring-event.entity';
import { UserType } from '../entities/user.entity';
import { makeAdminCaller, makeCaller } from '../testing/token.fixtures';
import { RecurringEventController } from './recurring-event.controller';
import { RecurringEventService } from './recurring-event.service';
import {
  PaginatedRecurringEventsDto,
  RecurringEventDetailDto,
} from './dto/recurring-event-response.dto';
import { SortOrder } from './dto/recurring-event-query.dto';
import { CreateRecurringEventDto } from './dto/create-recurring-event.dto';

// jwks-rsa pulls in an ESM-only dependency; the 401 test never fetches keys.
jest.mock('jwks-rsa', () => jest.fn(() => ({ getSigningKey: jest.fn() })));

describe('RecurringEventController', () => {
  let controller: RecurringEventController;
  let mockService: {
    findAllBySiteId: jest.Mock;
    createRecurringEvent: jest.Mock;
  };
  let mockCognito: { getUser: jest.Mock };

  const siteId = '1a3cc442-d41f-421d-af8e-311781e6c033';
  const sample: PaginatedRecurringEventsDto = {
    data: [
      {
        id: 'event-1',
        site: { id: siteId, name: 'Forest Hills Community Garden' },
        name: 'Fall Harvest Festival',
        date: '2026-10-25',
        time: '14:00:00',
        description: 'Join us for the annual harvest celebration',
        place: 'Main Garden Area',
      },
    ],
    total: 1,
    page: 1,
    limit: 10,
  };

  beforeEach(async () => {
    mockService = {
      findAllBySiteId: jest.fn(),
      createRecurringEvent: jest.fn(),
    };
    mockCognito = { getUser: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecurringEventController],
      providers: [
        { provide: RecurringEventService, useValue: mockService },
        { provide: CognitoService, useValue: mockCognito },
      ],
    }).compile();

    controller = module.get(RecurringEventController);
  });

  it('marks GET /recurringEvent/:site_id as @Public()', () => {
    const isPublic = Reflect.getMetadata(
      IS_PUBLIC_KEY,
      RecurringEventController.prototype.getRecurringEventsBySite,
    );
    expect(isPublic).toBe(true);
  });

  it('forwards site_id and query params to the service', async () => {
    mockService.findAllBySiteId.mockResolvedValue(sample);
    const query = { order: SortOrder.DESC, page: 2, limit: 5 };

    await expect(
      controller.getRecurringEventsBySite(siteId, query),
    ).resolves.toEqual(sample);
    expect(mockService.findAllBySiteId).toHaveBeenCalledWith(siteId, query);
  });

  it('returns empty data array when the site has no events', async () => {
    const emptyResponse: PaginatedRecurringEventsDto = {
      data: [],
      total: 0,
      page: 1,
      limit: 10,
    };
    mockService.findAllBySiteId.mockResolvedValue(emptyResponse);

    await expect(
      controller.getRecurringEventsBySite(siteId, {}),
    ).resolves.toEqual(emptyResponse);
  });

  it('propagates NotFoundException when the site does not exist', async () => {
    mockService.findAllBySiteId.mockRejectedValue(
      new NotFoundException('Site not found'),
    );

    await expect(
      controller.getRecurringEventsBySite(
        '00000000-0000-0000-0000-000000000000',
        {},
      ),
    ).rejects.toThrow(NotFoundException);
  });

  describe('POST /recurringEvent', () => {
    const body: CreateRecurringEventDto = {
      site_id: siteId,
      name: 'Saturday Workday',
      description: 'Weeding, mulching and watering',
      place: 'Main Garden Area',
      startDate: '2026-12-05',
      startTime: '09:00:00',
      endTime: '12:00:00',
      frequency: RecurrenceFrequency.WEEKLY,
      endDate: '2027-05-29',
    };
    const created: RecurringEventDetailDto = {
      id: 'event-new',
      site: { id: siteId, name: 'Forest Hills Community Garden' },
      name: body.name,
      date: body.startDate,
      time: body.startTime,
      endTime: body.endTime,
      description: body.description,
      place: body.place,
      frequency: body.frequency,
      endDate: body.endDate,
    };
    const req = {} as Request;

    it('passes the body and the verified caller to the service and returns the created event', async () => {
      const caller = makeCaller();
      mockCognito.getUser.mockReturnValue(caller);
      mockService.createRecurringEvent.mockResolvedValue(created);

      await expect(controller.createRecurringEvent(body, req)).resolves.toEqual(
        created,
      );
      expect(mockCognito.getUser).toHaveBeenCalledWith(req);
      expect(mockService.createRecurringEvent).toHaveBeenCalledWith(
        body,
        caller,
      );
    });

    it('protects the route: steward/admin roles, not public, RolesGuard, 201', () => {
      const handler = RecurringEventController.prototype.createRecurringEvent;
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
        UserType.ADMIN,
        UserType.STEWARD,
      ]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(
        RolesGuard,
      );
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(201);
    });

    it('propagates NotFoundException for an unknown site', async () => {
      mockService.createRecurringEvent.mockRejectedValue(
        new NotFoundException(`Site ${siteId} not found`),
      );

      await expect(controller.createRecurringEvent(body, req)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("propagates ForbiddenException for a steward on another steward's site", async () => {
      mockService.createRecurringEvent.mockRejectedValue(
        new ForbiddenException(
          'Stewards can only create recurring events for their own site',
        ),
      );

      await expect(controller.createRecurringEvent(body, req)).rejects.toThrow(
        ForbiddenException,
      );
    });

    // Runs the real global ValidationPipe config (main.ts) against the DTO.
    it('returns 400 naming the problem for an invalid payload', async () => {
      const pipe = new ValidationPipe({ whitelist: true });
      const invalid = {
        ...body,
        endTime: '08:00:00',
        frequency: 'yearly',
      };

      const error = await pipe
        .transform(invalid, {
          type: 'body',
          metatype: CreateRecurringEventDto,
        })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      const message = (
        (error as BadRequestException).getResponse() as { message: string[] }
      ).message;
      expect(message).toEqual(
        expect.arrayContaining([
          'endTime must be after startTime',
          'frequency must be one of: daily, weekly, biweekly, monthly',
        ]),
      );
    });

    // Runs the real guards against POST /recurringEvent's own metadata.
    describe('auth', () => {
      const originalEnv = { ...process.env };

      const contextFor = (request: Partial<Request>): ExecutionContext =>
        ({
          getHandler: () =>
            RecurringEventController.prototype.createRecurringEvent,
          getClass: () => RecurringEventController,
          switchToHttp: () => ({ getRequest: () => request }),
        } as unknown as ExecutionContext);

      beforeEach(() => {
        delete process.env.AUTH_DISABLED;
        process.env.COGNITO_USER_POOL_ID = 'us-east-2_test';
        process.env.COGNITO_CLIENT_ID = 'test-client';
      });

      afterAll(() => {
        process.env = originalEnv;
      });

      it('returns 401 for a request without a bearer token', async () => {
        const guard = new CognitoJWTGuard(new Reflector());

        await expect(
          guard.canActivate(contextFor({ headers: {} })),
        ).rejects.toThrow(UnauthorizedException);
      });

      it('returns 403 for a user who is not a steward or admin', () => {
        const guard = new RolesGuard(new Reflector());
        const request = {
          user: makeCaller({ 'cognito:groups': ['volunteers'] }),
        };

        expect(() => guard.canActivate(contextFor(request as never))).toThrow(
          ForbiddenException,
        );
      });

      it('returns 403 for a user in no groups at all', () => {
        const guard = new RolesGuard(new Reflector());
        const request = { user: makeCaller({ 'cognito:groups': undefined }) };

        expect(() => guard.canActivate(contextFor(request as never))).toThrow(
          ForbiddenException,
        );
      });

      it.each([
        ['steward', makeCaller()],
        ['admin', makeAdminCaller()],
      ])('allows a %s', (_label, user) => {
        const guard = new RolesGuard(new Reflector());

        expect(guard.canActivate(contextFor({ user } as never))).toBe(true);
      });
    });
  });
});
