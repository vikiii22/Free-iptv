import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmptyObject,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MaintenanceDto } from '../../public/dto/bootstrap.dto.js';
import { ThemeDefinitionDto } from '../../theme/theme.dto.js';

export class UpdateMaintenanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  message?: string;
}

export class ClassificationDto {
  @ApiProperty({ type: [String] }) seriesPatterns: string[];
  @ApiProperty({ type: [String] }) seriesGroups: string[];
  @ApiProperty({ type: [String] }) vodGroups: string[];
  @ApiProperty({ type: [String] }) vodExtensions: string[];
}

export class UpdateClassificationDto {
  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  seriesPatterns?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  seriesGroups?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  vodGroups?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  vodExtensions?: string[];
}

export class UpdateGlobalSettingsDto {
  @ApiPropertyOptional({ enum: ['open', 'invite', 'approval'] })
  @IsOptional()
  @IsIn(['open', 'invite', 'approval'])
  registrationMode?: 'open' | 'invite' | 'approval';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireEmailVerification?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  defaultMaxDevices?: number;

  @ApiPropertyOptional({ minimum: 60, maximum: 3600 })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(3600)
  accessTokenTtlSeconds?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  refreshTtlDays?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 72 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(72)
  refreshTtlHoursShort?: number;

  @ApiPropertyOptional({ minimum: 3, maximum: 20 })
  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(20)
  maxLoginAttempts?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  lockoutMinutes?: number;

  @ApiPropertyOptional({ type: UpdateMaintenanceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateMaintenanceDto)
  maintenance?: UpdateMaintenanceDto;

  @ApiPropertyOptional({ type: UpdateClassificationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateClassificationDto)
  classification?: UpdateClassificationDto;
}

export class TmdbSettingsDto {
  @ApiProperty({ description: 'Indica si hay una clave TMDB configurada; nunca se devuelve la clave' })
  hasTmdbKey: boolean;
}

export class UpdateTmdbKeyDto {
  @ApiProperty({ description: 'Clave API de TMDB; cadena vacía para eliminarla', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  apiKey: string;
}

export class TestTmdbKeyDto {
  @ApiPropertyOptional({ description: 'Clave a probar; si se omite se usa la guardada' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  apiKey?: string;
}

export class TmdbTestResultDto {
  @ApiProperty() ok: boolean;
  @ApiProperty() message: string;
}

export class SmtpSettingsDto {
  @ApiProperty()
  host: string;

  @ApiProperty()
  port: number;

  @ApiProperty()
  secure: boolean;

  @ApiProperty()
  user: string;

  @ApiProperty()
  from: string;

  @ApiProperty({ description: 'Indica si hay contraseña SMTP configurada; nunca se devuelve' })
  hasPassword: boolean;
}

export class GlobalSettingsDto {
  @ApiProperty({ enum: ['open', 'invite', 'approval'] })
  registrationMode: 'open' | 'invite' | 'approval';

  @ApiProperty()
  requireEmailVerification: boolean;

  @ApiProperty()
  defaultMaxDevices: number;

  @ApiProperty()
  accessTokenTtlSeconds: number;

  @ApiProperty()
  refreshTtlDays: number;

  @ApiProperty()
  refreshTtlHoursShort: number;

  @ApiProperty()
  maxLoginAttempts: number;

  @ApiProperty()
  lockoutMinutes: number;

  @ApiProperty({ type: MaintenanceDto })
  maintenance: MaintenanceDto;

  @ApiProperty({ type: TmdbSettingsDto })
  tmdb: TmdbSettingsDto;

  @ApiProperty({ type: SmtpSettingsDto })
  smtp: SmtpSettingsDto;

  @ApiProperty({ type: ClassificationDto })
  classification: ClassificationDto;
}

export class AdminSettingsResponseDto {
  @ApiProperty({ type: GlobalSettingsDto })
  settings: GlobalSettingsDto;
}

export class UpdateAppearanceDto {
  @ApiProperty({
    type: Object,
    description: 'Override parcial de ThemeDefinition; se fusiona con el tema por defecto y se valida',
    example: { brand: { name: 'JoseteV' }, colorSchemes: { dark: { primary: '#5A3FF0' } } },
  })
  @IsObject()
  @IsNotEmptyObject()
  override: Record<string, unknown>;
}

export class AppearanceResponseDto {
  @ApiProperty({ type: ThemeDefinitionDto })
  theme: ThemeDefinitionDto;
}

export class AdminAppearanceResponseDto extends AppearanceResponseDto {
  @ApiPropertyOptional({ type: Object, nullable: true, description: 'Override guardado, o null si no hay' })
  override: Record<string, unknown> | null;

  @ApiProperty({ type: ThemeDefinitionDto })
  defaults: ThemeDefinitionDto;
}
