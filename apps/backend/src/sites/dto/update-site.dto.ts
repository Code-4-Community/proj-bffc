import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { SiteType } from '../../entities/site.entity';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

// Both coordinates are validated whenever either one is sent, so a lone
// latitude or longitude is rejected instead of half-updating the point.
const hasCoordinate = (o: UpdateAddressDto) =>
  o.latitude !== undefined || o.longitude !== undefined;

const COORDINATES_TOGETHER =
  'latitude and longitude must be provided together, as numbers';

/**
 * Partial address update. Omitted fields keep their current values.
 * Fields use ValidateIf instead of IsOptional so an explicit `null` is
 * rejected rather than silently skipped.
 */
export class UpdateAddressDto {
  @ApiPropertyOptional({ example: '196 Washington St' })
  @ValidateIf((o) => o.street !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  street?: string;

  @ApiPropertyOptional({ example: 'Boston' })
  @ValidateIf((o) => o.city !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  city?: string;

  @ApiPropertyOptional({ example: 'MA', description: 'Two-letter state code' })
  @ValidateIf((o) => o.state !== undefined)
  @Transform(trimUpper)
  @IsString()
  @Matches(/^[A-Z]{2}$/, {
    message: 'address.state must be a two-letter state code, e.g. MA',
  })
  state?: string;

  @ApiPropertyOptional({ example: '02130' })
  @ValidateIf((o) => o.zip !== undefined)
  @Transform(trim)
  @IsString()
  @Matches(/^\d{5}(-\d{4})?$/, {
    message: 'address.zip must be a 5-digit ZIP or ZIP+4, e.g. 02130',
  })
  zip?: string;

  @ApiPropertyOptional({
    example: 42.3092,
    description: 'Required together with longitude',
  })
  @ValidateIf(hasCoordinate)
  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: COORDINATES_TOGETHER },
  )
  @Min(-90, { message: 'address.latitude must be between -90 and 90' })
  @Max(90, { message: 'address.latitude must be between -90 and 90' })
  latitude?: number;

  @ApiPropertyOptional({
    example: -71.1097,
    description: 'Required together with latitude',
  })
  @ValidateIf(hasCoordinate)
  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: COORDINATES_TOGETHER },
  )
  @Min(-180, { message: 'address.longitude must be between -180 and 180' })
  @Max(180, { message: 'address.longitude must be between -180 and 180' })
  longitude?: number;
}

/**
 * Admin-only partial site update. Omitted fields keep their current values,
 * and `address` may itself be partial.
 */
export class UpdateSiteDto {
  @ApiPropertyOptional({ example: 'Egleston Community Orchard' })
  @ValidateIf((o) => o.name !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ enum: SiteType })
  @ValidateIf((o) => o.type !== undefined)
  @IsEnum(SiteType, {
    message: `type must be one of: ${Object.values(SiteType).join(', ')}`,
  })
  type?: SiteType;

  @ApiPropertyOptional({ example: 'Founded in 2012 by neighbors...' })
  @ValidateIf((o) => o.history !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  history?: string;

  @ApiPropertyOptional({ example: 'Wheelchair accessible' })
  @ValidateIf((o) => o.accessibility !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  accessibility?: string;

  @ApiPropertyOptional({ example: '2012' })
  @ValidateIf((o) => o.foundingDate !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  foundingDate?: string;

  @ApiPropertyOptional({ example: 'Sunrise to sunset' })
  @ValidateIf((o) => o.hoursOpen !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  hoursOpen?: string;

  @ApiPropertyOptional({ type: () => UpdateAddressDto })
  @ValidateIf((o) => o.address !== undefined)
  @IsObject({ message: 'address must be an object' })
  @ValidateNested()
  @Type(() => UpdateAddressDto)
  address?: UpdateAddressDto;
}
