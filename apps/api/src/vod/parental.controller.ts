import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import {
  ParentalStateDto,
  ParentalUnlockDto,
  SetParentalPinDto,
  UnlockParentalDto,
  UpdateParentalDto,
} from './dto/parental.dto.js';
import { ParentalService } from './parental.service.js';

@ApiTags('parental')
@ApiBearerAuth()
@Controller('me/parental')
export class ParentalController {
  constructor(private readonly parentalService: ParentalService) {}

  @Get()
  @ApiOkResponse({ type: ParentalStateDto })
  state(@CurrentUser() user: AuthUser): Promise<ParentalStateDto> {
    return this.parentalService.getState(user.id);
  }

  @Put()
  @ApiOkResponse({ type: ParentalStateDto })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateParentalDto): Promise<ParentalStateDto> {
    return this.parentalService.updateSettings(user.id, dto);
  }

  @Post('pin')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: ParentalStateDto })
  setPin(@CurrentUser() user: AuthUser, @Body() dto: SetParentalPinDto): Promise<ParentalStateDto> {
    return this.parentalService.setPin(user.id, dto);
  }

  @Post('unlock')
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOkResponse({ type: ParentalUnlockDto })
  unlock(@CurrentUser() user: AuthUser, @Body() dto: UnlockParentalDto): Promise<ParentalUnlockDto> {
    return this.parentalService.unlock(user, dto.pin, dto.mediaId);
  }
}
