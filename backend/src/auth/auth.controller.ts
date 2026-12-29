import {
  Body,
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SessionService } from './session.service';
import { AccountService } from './account.service';
import { ChangePasswordDto, LoginDto, SetupDto } from './dto/login.dto';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly sessionService: SessionService,
    private readonly accountService: AccountService,
  ) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Whether the account still has to be created' })
  async status() {
    const setupRequired = !(await this.accountService.hasAccount());
    return { setupRequired, pinAccepted: setupRequired && this.accountService.pinAccepted() };
  }

  @Public()
  @Post('setup')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create the account (first start only), with the setup code or the current ADMIN_PIN' })
  @ApiResponse({ status: 200, description: 'Account created and signed in' })
  @ApiResponse({ status: 401, description: 'Wrong setup code or PIN' })
  @ApiResponse({ status: 409, description: 'The account already exists' })
  async setup(@Body() dto: SetupDto) {
    const user = await this.accountService.createAccount(dto.code, dto.username, dto.password);
    return { token: this.sessionService.generateSessionToken(user.id), username: user.username };
  }

  @Public()
  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with username and password' })
  @ApiResponse({ status: 200, description: 'Successfully authenticated' })
  @ApiResponse({ status: 401, description: 'Wrong username or password' })
  @ApiResponse({ status: 409, description: 'No account yet: create it first' })
  async login(@Body() dto: LoginDto) {
    if (!(await this.accountService.hasAccount())) {
      throw new ConflictException('Create the account first');
    }
    const user = await this.accountService.verifyLogin(dto.username, dto.password);
    if (!user) throw new UnauthorizedException('Wrong username or password');

    return {
      token: this.sessionService.generateSessionToken(user.id),
      username: user.username,
      message: 'Login successful',
    };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and invalidate session' })
  @ApiResponse({ status: 200, description: 'Successfully logged out' })
  async logout(@Headers('authorization') authHeader: string) {
    const token = bearer(authHeader);
    if (token) this.sessionService.invalidateSession(token);
    return { message: 'Logout successful' };
  }

  @Public()
  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate current session' })
  @ApiResponse({ status: 200, description: 'Session valid' })
  @ApiResponse({ status: 401, description: 'Session invalid' })
  async validate(@Headers('authorization') authHeader: string) {
    const userId = this.sessionUser(authHeader);
    return { valid: true, username: await this.accountService.getUsername(userId) };
  }

  @Post('change-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change the password; signs out every other session' })
  @ApiResponse({ status: 400, description: 'The current password is wrong' })
  async changePassword(@Headers('authorization') authHeader: string, @Body() dto: ChangePasswordDto) {
    const userId = this.sessionUser(authHeader);
    await this.accountService.changePassword(userId, dto.currentPassword, dto.newPassword);
    this.sessionService.invalidateUserSessions(userId, bearer(authHeader));
    return { message: 'Password changed' };
  }

  private sessionUser(authHeader: string | undefined): number {
    const token = bearer(authHeader);
    if (!token) throw new UnauthorizedException('No session token');
    const userId = this.sessionService.getSessionUserId(token);
    if (userId === undefined) throw new UnauthorizedException('Session expired or invalid');
    return userId;
  }
}

function bearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const [type, token] = header.split(' ');
  return type === 'Bearer' && token ? token : undefined;
}
