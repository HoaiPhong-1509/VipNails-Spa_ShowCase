export const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  missing_configuration:
    "Google Sign-In is temporarily unavailable. Please sign in with your email and password.",
  access_denied:
    "Google sign-in was cancelled or access was denied.",
  missing_parameters:
    "Invalid sign-in request. Please try again.",
  invalid_state:
    "Sign-in session expired or was invalid. Please try signing in again.",
  unverified_email:
    "Your Google account email is not verified. Please verify your email with Google and try again.",
  unauthorized:
    "Access denied. Your Google account is not authorized to access the Admin Portal.",
  identity_conflict:
    "Identity conflict. This Google account cannot be linked to the administrator profile.",
  account_disabled:
    "This administrator account is deactivated. Please contact the salon owner.",
  account_locked:
    "This account is temporarily locked due to repeated failed attempts. Please try again later.",
  auth_failed:
    "Authentication with Google failed. Please try again or use your password.",
  session_creation_failed:
    "Unable to establish a secure session. Please try again later.",
};

export const DEFAULT_LOGIN_ERROR_MESSAGE =
  "An error occurred during sign-in. Please try again or use your email and password.";

export const GOOGLE_OAUTH_INITIATION_URL = "/api/auth/google";

export interface LoginErrorDetail {
  title: string;
  description: string;
  suggestion?: string;
  actionType?: "retry" | "emergency" | "owner";
}

export const LOGIN_ERROR_DETAILS: Record<string, LoginErrorDetail> = {
  missing_configuration: {
    title: "Google Sign-In Unavailable",
    description: "Google authentication is temporarily not configured on this server.",
    suggestion: "Please use emergency password access below or contact the system administrator.",
    actionType: "emergency",
  },
  access_denied: {
    title: "Google Sign-In Cancelled",
    description: "You cancelled the Google sign-in process or access was denied on the consent screen.",
    suggestion: "Click 'Sign in with Google' and approve the requested account permissions to continue.",
    actionType: "retry",
  },
  missing_parameters: {
    title: "Incomplete Sign-In Request",
    description: "The authentication response received from Google was missing required security tokens.",
    suggestion: "Please try signing in again from this page.",
    actionType: "retry",
  },
  invalid_state: {
    title: "Security Session Expired",
    description: "Your sign-in security token has expired or was opened in another browser tab.",
    suggestion: "Please initiate sign-in again to generate a fresh, secure authentication token.",
    actionType: "retry",
  },
  unverified_email: {
    title: "Unverified Google Email",
    description: "Your Google account email address has not been verified by Google.",
    suggestion: "Please complete email verification in your Google Account security settings and try again.",
    actionType: "retry",
  },
  unauthorized: {
    title: "Access Denied — Account Not Authorized",
    description: "The Google account you signed in with is not authorized to access the Admin Portal.",
    suggestion: "Only pre-approved administrators can access this system. Please switch to an authorized Google account or ask the salon Super Admin to invite your email.",
    actionType: "owner",
  },
  identity_conflict: {
    title: "Account Conflict Detected",
    description: "This Google account cannot be linked to the administrator profile.",
    suggestion: "This administrator profile is already bound to a different Google identity. Please sign in with the original Google account.",
    actionType: "owner",
  },
  account_disabled: {
    title: "Administrator Account Deactivated",
    description: "This administrator account is currently deactivated.",
    suggestion: "Please contact the salon Super Admin or owner if you need your account reactivated.",
    actionType: "owner",
  },
  account_locked: {
    title: "Account Temporarily Locked",
    description: "This account has been temporarily locked due to repeated failed sign-in attempts.",
    suggestion: "For security, access is paused for 15 minutes. Please wait before trying again, or contact the salon Super Admin.",
    actionType: "owner",
  },
  invalid_token: {
    title: "Invalid Security Token",
    description: "Could not verify the identity token returned by Google.",
    suggestion: "Please try signing in again.",
    actionType: "retry",
  },
  session_creation_failed: {
    title: "Session Creation Failed",
    description: "Your Google identity was verified, but a secure administrative session could not be established.",
    suggestion: "Please refresh the page and try again.",
    actionType: "retry",
  },
  auth_failed: {
    title: "Authentication Failed",
    description: "We were unable to complete authentication with Google.",
    suggestion: "Please try again, or use emergency password access if you need immediate access.",
    actionType: "emergency",
  },
};

export const DEFAULT_LOGIN_ERROR_DETAIL: LoginErrorDetail = {
  title: "Sign-In Error",
  description: "An unexpected error occurred during Google sign-in.",
  suggestion: "Please try signing in again or use emergency password access.",
  actionType: "retry",
};

/**
 * Safely maps an untrusted error query parameter to a safe, user-facing error message.
 * Never reflects raw input to prevent XSS or content injection.
 */
export function getSafeLoginErrorMessage(
  errorCode: string | null | undefined,
): string | null {
  if (!errorCode || typeof errorCode !== "string") {
    return null;
  }

  const trimmedCode = errorCode.trim();
  if (trimmedCode === "") {
    return null;
  }

  return LOGIN_ERROR_MESSAGES[trimmedCode] || DEFAULT_LOGIN_ERROR_MESSAGE;
}

/**
 * Safely maps an untrusted error query parameter to rich, structured English error details.
 * Includes clear title, description, and actionable guidance.
 */
export function getSafeLoginErrorDetail(
  errorCode: string | null | undefined,
): LoginErrorDetail | null {
  if (!errorCode || typeof errorCode !== "string") {
    return null;
  }

  const trimmedCode = errorCode.trim();
  if (trimmedCode === "") {
    return null;
  }

  return LOGIN_ERROR_DETAILS[trimmedCode] || DEFAULT_LOGIN_ERROR_DETAIL;
}
