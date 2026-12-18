import { Transform } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateInviteDto {
  @ApiPropertyOptional({ description: 'Si se omite, se genera un código de 8 caracteres', example: 'VERANO26' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,32}$/, { message: 'El código debe tener entre 3 y 32 caracteres alfanuméricos' })
  code?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxUses?: number;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  note?: string;
}

export class InviteCodeDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  maxUses: number;

  @ApiProperty()
  usedCount: number;

  @ApiProperty()
  active: boolean;

  @ApiPropertyOptional({ nullable: true, format: 'date-time' })
  expiresAt: string | null;

  @ApiProperty()
  note: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class InviteListDto {
  @ApiProperty({ type: [InviteCodeDto] })
  items: InviteCodeDto[];
}
