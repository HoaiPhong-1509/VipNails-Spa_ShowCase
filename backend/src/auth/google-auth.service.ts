import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { OAuth2Client } from 'google-auth-library';
import * as crypto from 'crypto';
import {
  OAuthStateItem,
  GoogleTokenPayload,
  GoogleAuthResult,
} from './types/google-oauth.types';
import { SessionMetadata } from './types/session-metadata';
import { OAUTH_STATE_TTL_MS } from './constants/auth.constants';

@Injectable()
export class GoogleAuthService {
  private oauthClient: OAuth2Client | null = null;
  private readonly consumedStates = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    @Optional() customClient?: OAuth2Client,
  ) {
    if (customClient) {
      this.oauthClient = customClient;
    }
  }

  private cleanExpiredConsumedStates(): void {
    const now = Date.now();
    for (const [state, expiresAt] of this.consumedStates.entries()) {
      if (now > expiresAt) {
        this.consumedStates.delete(state);
      }
    }
  }

  isConfigured(): boolean {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const callbackUrl = process.env.GOOGLE_CALLBACK_URL;
    return Boolean(
      clientId &&
        clientId.trim() !== '' &&
        clientSecret &&
        clientSecret.trim() !== '' &&
        callbackUrl &&
        callbackUrl.trim() !== '',
    );
  }

  getOAuthClient(): OAuth2Client {
    if (this.oauthClient) {
      return this.oauthClient;
    }

    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Google OAuth is not configured on this server.',
      );
    }

    this.oauthClient = new OAuth2Client({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri: process.env.GOOGLE_CALLBACK_URL,
    });

    return this.oauthClient;
  }

  createOAuthState(existingCookieValue?: string): {
    state: string;
    stateCookieValue: string;
  } {
    const state = crypto.randomBytes(32).toString('hex');
    const now = Date.now();

    let stateList: OAuthStateItem[] = [];
    if (existingCookieValue) {
      try {
        const rawJson = Buffer.from(existingCookieValue, 'base64').toString(
          'utf-8',
        );
        const parsed: unknown = JSON.parse(rawJson);
        if (Array.isArray(parsed)) {
          this.cleanExpiredConsumedStates();
          stateList = parsed.filter(
            (item: unknown): item is OAuthStateItem =>
              typeof item === 'object' &&
              item !== null &&
              'state' in item &&
              'createdAt' in item &&
              typeof (item as OAuthStateItem).state === 'string' &&
              typeof (item as OAuthStateItem).createdAt === 'number' &&
              !this.consumedStates.has((item as OAuthStateItem).state) &&
              now - (item as OAuthStateItem).createdAt < OAUTH_STATE_TTL_MS,
          );
        }
      } catch {
        stateList = [];
      }
    }

    // Keep at most 5 recent states to prevent cookie bloat
    if (stateList.length >= 5) {
      stateList.shift();
    }

    stateList.push({ state, createdAt: now });

    const stateCookieValue = Buffer.from(JSON.stringify(stateList)).toString(
      'base64',
    );

    return { state, stateCookieValue };
  }

  validateAndConsumeState(
    incomingState: string,
    stateCookieValue?: string,
  ): {
    isValid: boolean;
    remainingStateCookie: string | null;
  } {
    if (!incomingState || !stateCookieValue) {
      return { isValid: false, remainingStateCookie: null };
    }

    this.cleanExpiredConsumedStates();

    if (this.consumedStates.has(incomingState)) {
      return { isValid: false, remainingStateCookie: null };
    }

    const now = Date.now();
    let stateList: OAuthStateItem[] = [];

    try {
      const rawJson = Buffer.from(stateCookieValue, 'base64').toString('utf-8');
      const parsed: unknown = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        stateList = parsed.filter(
          (item: unknown): item is OAuthStateItem =>
            typeof item === 'object' &&
            item !== null &&
            'state' in item &&
            'createdAt' in item &&
            typeof (item as OAuthStateItem).state === 'string' &&
            typeof (item as OAuthStateItem).createdAt === 'number',
        );
      }
    } catch {
      return { isValid: false, remainingStateCookie: null };
    }

    let matchedIndex = -1;
    const incomingBuffer = Buffer.from(incomingState);

    for (let i = 0; i < stateList.length; i++) {
      const item = stateList[i];
      if (
        !item ||
        typeof item.state !== 'string' ||
        typeof item.createdAt !== 'number'
      ) {
        continue;
      }

      // Check TTL
      if (now - item.createdAt > OAUTH_STATE_TTL_MS) {
        continue;
      }

      const itemBuffer = Buffer.from(item.state);
      if (
        itemBuffer.length === incomingBuffer.length &&
        crypto.timingSafeEqual(itemBuffer, incomingBuffer)
      ) {
        matchedIndex = i;
        break;
      }
    }

    if (matchedIndex === -1) {
      return { isValid: false, remainingStateCookie: null };
    }

    // Atomically mark state as consumed in-memory
    this.consumedStates.set(incomingState, now + OAUTH_STATE_TTL_MS);

    // Consume the matched state (single-use)
    stateList.splice(matchedIndex, 1);

    // Filter out remaining expired states
    const remaining = stateList.filter(
      (item) => now - item.createdAt < OAUTH_STATE_TTL_MS,
    );

    const remainingCookie =
      remaining.length > 0
        ? Buffer.from(JSON.stringify(remaining)).toString('base64')
        : null;

    return {
      isValid: true,
      remainingStateCookie: remainingCookie,
    };
  }

  generateAuthorizationUrl(existingCookieValue?: string): {
    url: string;
    stateCookieValue: string;
  } {
    const client = this.getOAuthClient();
    const { state, stateCookieValue } =
      this.createOAuthState(existingCookieValue);

    const url = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account',
    });

    return { url, stateCookieValue };
  }

  async exchangeCodeAndVerifyToken(code: string): Promise<GoogleTokenPayload> {
    const client = this.getOAuthClient();

    const { tokens } = await client.getToken(code);
    if (!tokens || !tokens.id_token) {
      throw new Error('Google did not return an ID token');
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: clientId,
    });

    const payload = ticket.getPayload();
    if (!payload) {
      throw new Error('Missing ID token payload');
    }

    if (payload.iss) {
      const acceptedIssuers = [
        'accounts.google.com',
        'https://accounts.google.com',
      ];
      if (!acceptedIssuers.includes(payload.iss)) {
        throw new Error('Invalid Google token issuer');
      }
    }

    if (payload.aud && payload.aud !== clientId) {
      throw new Error('Invalid Google token audience');
    }

    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
      throw new Error('Google ID token has expired');
    }

    if (
      !payload.sub ||
      typeof payload.sub !== 'string' ||
      payload.sub.trim() === ''
    ) {
      throw new Error('Invalid or missing Google subject ID');
    }

    if (
      !payload.email ||
      typeof payload.email !== 'string' ||
      payload.email.trim() === ''
    ) {
      throw new Error('Invalid or missing Google email claim');
    }

    if (payload.email_verified !== true) {
      throw new Error('Google email is not verified');
    }

    return {
      sub: payload.sub,
      email: payload.email,
      email_verified: payload.email_verified,
      name: payload.name,
      picture: payload.picture,
    };
  }

  async authenticateWithGoogle(
    code: string,
    metadata?: SessionMetadata,
  ): Promise<GoogleAuthResult> {
    if (!this.isConfigured()) {
      return { success: false, error: 'missing_configuration' };
    }

    let payload: GoogleTokenPayload;
    try {
      payload = await this.exchangeCodeAndVerifyToken(code);
    } catch (err: unknown) {
      const message = (err as Error)?.message || '';
      if (message.includes('not verified')) {
        return { success: false, error: 'unverified_email' };
      }
      return { success: false, error: 'invalid_token' };
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const googleSubjectId = payload.sub;

    // 1. Primary lookup by stable googleSubjectId
    let isFirstTimeLinking = false;
    let admin = await this.prisma.adminUser.findUnique({
      where: { googleSubjectId },
    });

    // 2. Secondary lookup by pre-provisioned email
    if (!admin) {
      admin = await this.prisma.adminUser.findUnique({
        where: { email: normalizedEmail },
      });

      if (!admin) {
        // Strict allowlist: never create admin account during login
        return { success: false, error: 'unauthorized' };
      }

      // Conflict: Admin user already linked to a different Google account
      if (admin.googleSubjectId && admin.googleSubjectId !== googleSubjectId) {
        return { success: false, error: 'identity_conflict' };
      }

      isFirstTimeLinking = true;
    }

    // 3. Status checks (enforced before any updates or session issuance)
    if (!admin.isActive) {
      return { success: false, error: 'account_disabled' };
    }

    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      return { success: false, error: 'account_locked' };
    }

    // 4. Identity linking or Login update
    if (isFirstTimeLinking) {
      // Safe atomic linking: CAS check ensuring googleSubjectId is still null.
      // If a concurrent request already linked this account, count will be 0.
      try {
        const updateResult = await this.prisma.adminUser.updateMany({
          where: {
            id: admin.id,
            googleSubjectId: null,
          },
          data: {
            googleSubjectId,
            lastLoginAt: new Date(),
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        });

        if (updateResult.count === 0) {
          return { success: false, error: 'identity_conflict' };
        }
      } catch {
        return { success: false, error: 'identity_conflict' };
      }
    } else {
      // Existing linked admin: update last login and reset lockout
      admin = await this.prisma.adminUser.update({
        where: { id: admin.id },
        data: {
          lastLoginAt: new Date(),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    }

    // 5. Issue server-side session
    try {
      const { sessionToken } = await this.authService.issueSession(
        admin.id,
        metadata,
      );
      return { success: true, sessionToken };
    } catch {
      return { success: false, error: 'session_creation_failed' };
    }
  }
}
