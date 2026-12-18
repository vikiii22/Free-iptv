import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import { HomeResponseDto } from './dto/home.dto.js';
import { HomeService } from './home.service.js';

@ApiTags('home')
@ApiBearerAuth()
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get()
  @ApiOkResponse({ type: HomeResponseDto })
  home(@CurrentUser() user: AuthUser): Promise<HomeResponseDto> {
    return this.homeService.getHome(user);
  }
}
