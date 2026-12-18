import { ApiProperty } from '@nestjs/swagger';
import { ThemeDefinitionDto } from '../../theme/theme.dto.js';

export class AppInfoDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  version: string;

  @ApiProperty()
  apiVersion: string;
}

export class RegistrationInfoDto {
  @ApiProperty({ enum: ['open', 'invite', 'approval'] })
  mode: string;

  @ApiProperty()
  requiresEmailVerification: boolean;

  @ApiProperty()
  requiresInvite: boolean;

  @ApiProperty()
  requiresApproval: boolean;
}

export class MaintenanceDto {
  @ApiProperty()
  enabled: boolean;

  @ApiProperty()
  message: string;
}

export class FeatureFlagsDto {
  @ApiProperty()
  tmdb: boolean;

  @ApiProperty()
  addons: boolean;

  @ApiProperty()
  live: boolean;

  @ApiProperty()
  epg: boolean;

  @ApiProperty()
  vod: boolean;
}

export class BootstrapResponseDto {
  @ApiProperty({ type: AppInfoDto })
  app: AppInfoDto;

  @ApiProperty({ type: ThemeDefinitionDto })
  theme: ThemeDefinitionDto;

  @ApiProperty({ type: RegistrationInfoDto })
  registration: RegistrationInfoDto;

  @ApiProperty({ type: MaintenanceDto })
  maintenance: MaintenanceDto;

  @ApiProperty({ type: [String], example: ['es', 'en'] })
  locales: string[];

  @ApiProperty({ type: FeatureFlagsDto })
  features: FeatureFlagsDto;
}
