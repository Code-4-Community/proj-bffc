import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiNotFoundResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { SitesService } from './sites.service';
import { SiteResponseDto } from './dto/site-response.dto';
import { CreateSiteDto } from './dto/create-site.dto';
import { Roles } from '../aws/cognito/roles.decorator';
import { RolesGuard } from '../aws/cognito/roles.guard';
import { UserType } from '../entities/user.entity';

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

  @Post()
  @Roles(UserType.ADMIN)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a new site',
    description:
      'Creates a site and its address in a single transaction. Admin only.',
  })
  @ApiCreatedResponse({
    description: 'Site created successfully',
    type: SiteResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Missing or invalid field' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid authentication' })
  @ApiForbiddenResponse({ description: 'User is not an admin' })
  async createSite(@Body() dto: CreateSiteDto): Promise<SiteResponseDto> {
    return this.sitesService.create(dto);
  }
}
