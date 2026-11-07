/**
 * VIP NAILS & SPA — Frontend Policy Constants (Showcase Version)
 * 
 * Defines the current active policy versions rendered in the UI
 * and transmitted in appointment and kiosk check-in request payloads.
 */

export const CURRENT_TOS_VERSION = 'showcase-terms-v1';
export const CURRENT_PRIVACY_VERSION = 'showcase-privacy-v1';
export const CURRENT_TOS_EFFECTIVE_DATE = 'November 01, 2026';
export const CURRENT_PRIVACY_EFFECTIVE_DATE = 'November 01, 2026';

export enum PolicyType {
  TERMS_OF_SERVICE = 'TERMS_OF_SERVICE',
  PRIVACY_POLICY_NOTICE = 'PRIVACY_POLICY_NOTICE',
}

export enum AgreementSource {
  ONLINE_BOOKING = 'ONLINE_BOOKING',
  KIOSK_WALKIN = 'KIOSK_WALKIN',
  KIOSK_ONLINE = 'KIOSK_ONLINE',
}
