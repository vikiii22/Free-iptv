import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PlaybackChannelInfoDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() number: number;
}

export class PlaybackTicketDto {
  @ApiProperty({ description: 'URL del proxy HLS con token cifrado de corta duración; nunca es la URL original' })
  proxyUrl: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'URL del proxy del stream TS continuo (canales Xtream) para reproducción nativa directa sin FFmpeg',
  })
  directProxyUrl?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'URL del proxy de transcodificación MPEG-TS H.264/AAC para fallback del reproductor web; solo si el usuario tiene flagFfmpeg',
  })
  transcodeProxyUrl?: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt: string;

  @ApiProperty({ enum: ['live'] })
  mode: 'live';

  @ApiProperty({ type: PlaybackChannelInfoDto })
  channel: PlaybackChannelInfoDto;
}
