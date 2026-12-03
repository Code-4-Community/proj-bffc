import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { SiteType } from '../../entities/site.entity';

export class CreateAddressDto {
  @ApiProperty({ example: '360 Huntington Ave' })
  @IsString()
  @IsNotEmpty()
  street!: string;

  @ApiProperty({ example: 'Boston' })
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiProperty({ example: 'MA' })
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: '02115' })
  @IsString()
  @IsNotEmpty()
  zip!: string;

  @ApiProperty({ example: 42.339, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: -71.0886, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class CreateSiteDto {
  @ApiProperty({ example: 'Egleston Community Orchard' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: SiteType, example: SiteType.EMERGING_COALITION })
  @IsEnum(SiteType)
  type!: SiteType;

  @ApiProperty({ example: 'Founded in 2012...' })
  @IsString()
  @IsNotEmpty()
  history!: string;

  @ApiProperty({ example: 'Wheelchair accessible' })
  @IsString()
  @IsNotEmpty()
  accessibility!: string;

  @ApiPropertyOptional({ example: '2012' })
  @IsOptional()
  @IsString()
  foundingDate?: string;

  @ApiPropertyOptional({ example: 'Sunrise to sunset' })
  @IsOptional()
  @IsString()
  hoursOpen?: string;

  @ApiProperty({ type: CreateAddressDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => CreateAddressDto)
  address!: CreateAddressDto;
}
