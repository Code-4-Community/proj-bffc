import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { AnnouncementsService } from './announcements.service';
import { AnnouncementResponseDto } from './dto/announcement-response.dto';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { CreatedAnnouncementResponseDto } from './dto/created-announcement-response.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

@ApiTags('Announcements')
@Controller('announcement')
export class AnnouncementsController {
  constructor(
    private readonly announcementsService: AnnouncementsService,
    private readonly cognitoService: CognitoService,
  ) {}

  /**
   * Steward or admin: publish an announcement to a site page.
   */
  @Post()
  @Roles(UserType.ADMIN, UserType.STEWARD)
  @UseGuards(RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Publish an announcement',
    description:
      'Steward or admin only. Posts an announcement to a site, dated today ' +
      'and authored by the caller. Stewards may only post to their own site; ' +
      'admins may post to any site.',
  })
  @ApiCreatedResponse({ type: CreatedAnnouncementResponseDto })
  @ApiBadRequestResponse({
    description: 'Missing, empty, or too-long body, or a malformed site ID',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  @ApiForbiddenResponse({
    description:
      'Caller is not a steward or admin, has no linked user account, ' +
      'or is a steward posting to a site they do not steward',
  })
  @ApiNotFoundResponse({ description: 'Site not found' })
  createAnnouncement(
    @Body() body: CreateAnnouncementDto,
    @Req() req: Request,
  ): Promise<CreatedAnnouncementResponseDto> {
    return this.announcementsService.create(
      body,
      this.cognitoService.getUser(req),
    );
  }

  /**
   * Public site-page list of steward announcements for one site.
   */
  @Get(':site_id')
  @Public()
  @ApiOperation({
    summary: 'List announcements for a site',
    description:
      'Returns steward-published announcements for the given site, newest first. ' +
      'An empty array means the site exists but has no announcements. Unknown `site_id` is 404.',
  })
  @ApiParam({
    name: 'site_id',
    description: 'Site UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiOkResponse({ type: [AnnouncementResponseDto] })
  @ApiNotFoundResponse({ description: 'Site not found' })
  getAnnouncementsBySite(
    @Param('site_id', ParseUUIDPipe) siteId: string,
  ): Promise<AnnouncementResponseDto[]> {
    return this.announcementsService.findAllBySiteId(siteId);
  }

  /**
   * Steward or admin: edit an announcement in place.
   */
  @Patch(':id')
  @Roles(UserType.ADMIN, UserType.STEWARD)
  @UseGuards(RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update an announcement',
    description:
      'Steward or admin only. Partially updates an announcement; omitted ' +
      'fields are unchanged. Stewards may only edit announcements on their ' +
      'own site; admins may edit any.',
  })
  @ApiParam({
    name: 'id',
    description: 'Announcement UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiOkResponse({ type: AnnouncementResponseDto })
  @ApiBadRequestResponse({
    description: 'Malformed ID, empty body, or an invalid field value',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  @ApiForbiddenResponse({
    description:
      'Caller is not a steward or admin, or is a steward editing an ' +
      'announcement on a site they do not steward',
  })
  @ApiNotFoundResponse({ description: 'Announcement not found' })
  updateAnnouncement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateAnnouncementDto,
    @Req() req: Request,
  ): Promise<AnnouncementResponseDto> {
    return this.announcementsService.update(
      id,
      body,
      this.cognitoService.getUser(req),
    );
  }
}