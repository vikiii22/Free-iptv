import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const PIN_PATTERN = /^\d{4,8}$/;

export class ParentalStateDto {
  @ApiProperty() enabled: boolean;
  @ApiProperty() maxRating: number;
  @ApiProperty() hasPin: boolean;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lockedUntil: string | null;
}

export class UpdateParentalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 18 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(18)
  maxRating?: number;

  @ApiPropertyOptional({ description: 'PIN nuevo de 4 a 8 dígitos' })
  @IsOptional()
  @IsString()
  @Matches(PIN_PATTERN, { message: 'El PIN debe tener entre 4 y 8 dígitos' })
  pin?: string;

  @ApiPropertyOptional({ description: 'PIN actual; obligatorio para cambiar o desactivar' })
  @IsOptional()
  @IsString()
  @Matches(PIN_PATTERN, { message: 'El PIN debe tener entre 4 y 8 dígitos' })
  currentPin?: string;
}

export class SetParentalPinDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(PIN_PATTERN, { message: 'El PIN debe tener entre 4 y 8 dígitos' })
  currentPin?: string;

  @ApiProperty()
  @IsString()
  @Matches(PIN_PATTERN, { message: 'El PIN debe tener entre 4 y 8 dígitos' })
  pin: string;
}

export class UnlockParentalDto {
  @ApiProperty()
  @IsString()
  @Matches(PIN_PATTERN, { message: 'El PIN debe tener entre 4 y 8 dígitos' })
  pin: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  mediaId: string;
}

export class ParentalUnlockDto {
  @ApiProperty() unlockToken: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
}
