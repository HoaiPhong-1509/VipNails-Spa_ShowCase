export interface SessionMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface IssuedSession {
  sessionToken: string;
  expiresAt: Date;
}
