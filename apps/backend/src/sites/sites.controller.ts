import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { Roles } from '../aws/cognito/roles.decorator';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { UserType } from '../entities/user.entity';
import { SiteResponseDto } from './dto/site-response.dto';
import { UpdateSiteDto } from './dto/update-site.dto';
import { SitesService } from './sites.service';

@ApiTags('Sites')
@Controller('site')
export class SitesController {
  constructor(private sitesService: SitesService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Get site details by ID',
    description:
      'Returns comprehensive site information including address, steward, gallery, plant inventory, and partner organizations. Excludes events, announcements, and testimonials.',
  })
  @ApiParam({
    name: 'id',
    description: 'Site UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Site details retrieved successfully',
    type: SiteResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Site not found',
  })
  async getSite(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SiteResponseDto> {
    return this.sitesService.findOne(id);
  }

  /**
   * Admin only: edit a site and its address in place.
   */
  @Patch(':id')
  @Roles(UserType.ADMIN)
  @UseGuards(RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update a site',
    description:
      'Admin only. Partially updates a site and, optionally, its address in a ' +
      'single transaction. Omitted fields are unchanged, including omitted ' +
      'address fields. Coordinates must be sent together as latitude and ' +
      'longitude. A site with no address needs a full address to create one.',
  })
  @ApiParam({
    name: 'id',
    description: 'Site UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiOkResponse({ type: SiteResponseDto })
  @ApiBadRequestResponse({
    description:
      'Malformed ID, empty body, invalid field, or invalid coordinates',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  @ApiForbiddenResponse({ description: 'Caller is not an admin' })
  @ApiNotFoundResponse({ description: 'Site not found' })
  updateSite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateSiteDto,
  ): Promise<SiteResponseDto> {
    return this.sitesService.update(id, body);
  }
}
