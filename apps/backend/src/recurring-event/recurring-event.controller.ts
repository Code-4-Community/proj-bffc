import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Request } from 'express';

import { Public } from '../aws/cognito/cognito.decorator';
import { CognitoService } from '../aws/cognito/cognito.service';
import { Roles } from '../aws/cognito/roles.decorator';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { UserType } from '../entities/user.entity';
import { CreateRecurringEventDto } from './dto/create-recurring-event.dto';
import { RecurringEventQueryDto } from './dto/recurring-event-query.dto';
import {
  PaginatedRecurringEventsDto,
  RecurringEventDetailDto,
} from './dto/recurring-event-response.dto';
import { RecurringEventService } from './recurring-event.service';

@ApiTags('Recurring Events')
@Controller('recurringEvent')
export class RecurringEventController {
  constructor(
    private readonly recurringEventService: RecurringEventService,
    private readonly cognitoService: CognitoService,
  ) {}

  /**
   * Steward or admin: define a recurring event series on a site.
   */
  @Post()
  @Roles(UserType.ADMIN, UserType.STEWARD)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a recurring event',
    description:
      'Steward or admin only. Defines an event once with a recurrence rule ' +
      '(frequency + end date). Stewards may only create events for their own ' +
      'site; admins may create them for any site.',
  })
  @ApiCreatedResponse({ type: RecurringEventDetailDto })
  @ApiBadRequestResponse({
    description: 'Missing or invalid field; message names the problem',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  @ApiForbiddenResponse({
    description:
      'Caller is not a steward or admin, or a steward targeted a site they do not steward',
  })
  @ApiNotFoundResponse({ description: 'site_id does not match any site' })
  createRecurringEvent(
    @Body() body: CreateRecurringEventDto,
    @Req() req: Request,
  ): Promise<RecurringEventDetailDto> {
    return this.recurringEventService.createRecurringEvent(
      body,
      this.cognitoService.getUser(req),
    );
  }

  /**
   * Public list of recurring events for a site.
   */
  @Get(':site_id')
  @Public()
  @ApiOperation({
    summary: 'List recurring events for a site',
    description:
      'Returns paginated recurring events for the given site, sorted by date. ' +
      'Defaults to 10 items per page (max 50). Supports sorting order (asc/desc) via query params. ' +
      'Response includes total count for pagination. Unknown `site_id` returns 404.',
  })
  @ApiParam({
    name: 'site_id',
    description: 'Site UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiOkResponse({ type: PaginatedRecurringEventsDto })
  @ApiNotFoundResponse({ description: 'Site not found' })
  getRecurringEventsBySite(
    @Param('site_id', ParseUUIDPipe) siteId: string,
    @Query() query: RecurringEventQueryDto,
  ): Promise<PaginatedRecurringEventsDto> {
    return this.recurringEventService.findAllBySiteId(siteId, query);
  }
}
