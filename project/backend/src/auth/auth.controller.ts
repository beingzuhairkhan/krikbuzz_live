import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { SignupDto, LoginDto, AuthResponseDto } from './dto/auth.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { LocalThrottleGuard } from './local-throttle.guard';

@ApiTags('auth')
@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  @UseGuards(LocalThrottleGuard)
  @HttpCode(201)
  signup(@Body() dto: SignupDto): Promise<AuthResponseDto> {
    return this.auth.signup(dto) as Promise<AuthResponseDto>;
  }

  @Post('login')
  @UseGuards(LocalThrottleGuard)
  @HttpCode(200)
  login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.auth.login(dto) as Promise<AuthResponseDto>;
  }

  @Post('me')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  me(): { ok: boolean } {
    return { ok: true };
  }
}
