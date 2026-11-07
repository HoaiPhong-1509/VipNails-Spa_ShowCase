export interface OAuthStateItem {
  state: string;
  createdAt: number;
}

export interface GoogleTokenPayload {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
}

export interface GoogleAuthResult {
  success: boolean;
  sessionToken?: string;
  error?:
    | 'missing_configuration'
    | 'missing_parameters'
    | 'invalid_state'
    | 'access_denied'
    | 'invalid_token'
    | 'unverified_email'
    | 'unauthorized'
    | 'account_disabled'
    | 'account_locked'
    | 'identity_conflict'
    | 'session_creation_failed';
}
