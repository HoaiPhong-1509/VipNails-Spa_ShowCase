import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import { LoginDto } from './dto/login.dto';
import type { Request, Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthenticatedAdmin } from './types/authenticated-admin';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  ADMIN_SESSION_COOKIE_NAME,
  getAdminSessionCookieOptions,
  getAdminSessionClearCookieOptions,
  OAUTH_STATE_COOKIE_NAME,
  getOAuthStateCookieOptions,
  getOAuthStateClearCookieOptions,
} from './constants/auth.constants';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly googleAuthService: GoogleAuthService,
  ) {}

  @Post('login')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin login' })
  @ApiResponse({
    status: 200,
    description: 'Login successful',
    schema: {
      example: {
        user: { id: 'uuid', email: 'admin@example.com', role: 'ADMIN' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req?: Request,
  ) {
    const ipAddress = req?.ip || req?.socket?.remoteAddress;
    const userAgent = req?.headers?.['user-agent'];

    const { user, sessionToken } = await this.authService.login(loginDto, {
      ipAddress,
      userAgent,
    });

    res.cookie(
      ADMIN_SESSION_COOKIE_NAME,
      sessionToken,
      getAdminSessionCookieOptions(),
    );

    return { user };
  }

  @Get('google')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Initiate Google SSO for admin login' })
  @ApiResponse({
    status: 302,
    description: 'Redirects to Google OAuth consent',
  })
  googleAuth(@Req() req: Request, @Res() res: Response) {
    if (!this.googleAuthService.isConfigured()) {
      return res.redirect('/admin/login?error=missing_configuration');
    }

    const stateCookie = (req.cookies as Record<string, string> | undefined)?.[
      OAUTH_STATE_COOKIE_NAME
    ];
    const { url, stateCookieValue } =
      this.googleAuthService.generateAuthorizationUrl(stateCookie);

    res.cookie(
      OAUTH_STATE_COOKIE_NAME,
      stateCookieValue,
      getOAuthStateCookieOptions(),
    );

    return res.redirect(url);
  }

  @Get('google/callback')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Handle Google OAuth callback and issue admin session',
  })
  @ApiResponse({
    status: 302,
    description: 'Redirects to admin dashboard or login with error',
  })
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const query = req.query as Record<string, string | undefined>;
    const errorParam = query.error;
    const code = query.code;
    const state = query.state;

    const stateCookie = (req.cookies as Record<string, string> | undefined)?.[
      OAUTH_STATE_COOKIE_NAME
    ];

    if (errorParam) {
      res.clearCookie(
        OAUTH_STATE_COOKIE_NAME,
        getOAuthStateClearCookieOptions(),
      );
      return res.redirect('/admin/login?error=access_denied');
    }

    if (!code || !state) {
      res.clearCookie(
        OAUTH_STATE_COOKIE_NAME,
        getOAuthStateClearCookieOptions(),
      );
      return res.redirect('/admin/login?error=missing_parameters');
    }

    const { isValid, remainingStateCookie } =
      this.googleAuthService.validateAndConsumeState(state, stateCookie);

    if (remainingStateCookie) {
      res.cookie(
        OAUTH_STATE_COOKIE_NAME,
        remainingStateCookie,
        getOAuthStateCookieOptions(),
      );
    } else {
      res.clearCookie(
        OAUTH_STATE_COOKIE_NAME,
        getOAuthStateClearCookieOptions(),
      );
    }

    if (!isValid) {
      return res.redirect('/admin/login?error=invalid_state');
    }

    const ipAddress = req.ip || req.socket?.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const authResult = await this.googleAuthService.authenticateWithGoogle(
      code,
      { ipAddress, userAgent },
    );

    if (!authResult.success) {
      return res.redirect(
        `/admin/login?error=${authResult.error || 'auth_failed'}`,
      );
    }

    res.cookie(
      ADMIN_SESSION_COOKIE_NAME,
      authResult.sessionToken!,
      getAdminSessionCookieOptions(),
    );

    return res.redirect('/admin/business-settings');
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin logout' })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = req.cookies as Record<string, string> | undefined;
    const sessionToken = cookies?.[ADMIN_SESSION_COOKIE_NAME] ?? '';
    await this.authService.logout(sessionToken);

    res.clearCookie(
      ADMIN_SESSION_COOKIE_NAME,
      getAdminSessionClearCookieOptions(),
    );

    return { message: 'Logged out' };
  }

  @Get('me')
  @UseGuards(AdminAuthGuard)
  @ApiCookieAuth(ADMIN_SESSION_COOKIE_NAME)
  @ApiOperation({ summary: 'Get current authenticated admin user' })
  @ApiResponse({ status: 200, description: 'User info returned successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  getMe(@CurrentUser() user: AuthenticatedAdmin) {
    return { user };
  }
}
