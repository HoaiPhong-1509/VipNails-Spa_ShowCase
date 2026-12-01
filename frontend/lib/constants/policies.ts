/**
 * VIP NAILS & SPA — Frontend Policy Constants
 * 
 * Defines the current active policy versions rendered in the UI
 * and transmitted in appointment and kiosk check-in request payloads.
 */

export const CURRENT_TOS_VERSION = 'tos-2026.10-v2';
export const CURRENT_PRIVACY_VERSION = 'privacy-2026.10-v1';
export const CURRENT_TOS_EFFECTIVE_DATE = 'October 22, 2026';
export const CURRENT_PRIVACY_EFFECTIVE_DATE = 'October 22, 2026';

export enum PolicyType {
  TERMS_OF_SERVICE = 'TERMS_OF_SERVICE',
  PRIVACY_POLICY_NOTICE = 'PRIVACY_POLICY_NOTICE',
}

export enum AgreementSource {
  ONLINE_BOOKING = 'ONLINE_BOOKING',
  KIOSK_WALKIN = 'KIOSK_WALKIN',
  KIOSK_ONLINE = 'KIOSK_ONLINE',
}
