import { IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CheckHealthDto {
  @ApiPropertyOptional({ description: 'Si se indica, solo se comprueba ese canal' })
  @IsOptional()
  @IsMongoId()
  channelId?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 200, description: 'Canales a comprobar si no se indica channelId' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
