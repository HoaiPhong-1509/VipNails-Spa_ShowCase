/**
 * VIP NAILS & SPA — Policy Constants & Registry
 *
 * Defines the canonical policy versions, cryptographic SHA-256 hashes,
 * and archive references for audit evidence verification.
 *
 * Note: These values identify canonical archive content in the repository;
 * they do not themselves prove that a customer viewed or agreed.
 */

export enum PolicyType {
  TERMS_OF_SERVICE = 'TERMS_OF_SERVICE',
  PRIVACY_POLICY_NOTICE = 'PRIVACY_POLICY_NOTICE',
  SMS_COMMUNICATION_OPT_IN = 'SMS_COMMUNICATION_OPT_IN', // Future extensibility (not active)
}

export enum AgreementSource {
  ONLINE_BOOKING = 'ONLINE_BOOKING',
  KIOSK_WALKIN = 'KIOSK_WALKIN',
  KIOSK_ONLINE = 'KIOSK_ONLINE',
}

export interface PolicyDefinition {
  type: PolicyType;
  version: string;
  hash: string;
  archiveFile: string;
  effectiveDate: string;
  /** Flag indicating whether the effective date and text have formal owner approval */
  isApprovedByOwner: boolean;
}

export const POLICY_RETENTION_YEARS = 5;

export const ACTIVE_POLICIES: Record<
  PolicyType.TERMS_OF_SERVICE | PolicyType.PRIVACY_POLICY_NOTICE,
  PolicyDefinition
> = {
  [PolicyType.TERMS_OF_SERVICE]: {
    type: PolicyType.TERMS_OF_SERVICE,
    version: 'tos-2026.10-v2',
    hash: 'cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
    archiveFile: 'tos-2026.10-v2.txt',
    effectiveDate: '2026-10-22', // Preserved metadata; pending formal owner sign-off
    isApprovedByOwner: false,
  },
  [PolicyType.PRIVACY_POLICY_NOTICE]: {
    type: PolicyType.PRIVACY_POLICY_NOTICE,
    version: 'privacy-2026.10-v1',
    hash: '34f042fe3ed4c2781b767ef3a907f0bf4bd3e21cfe683c9e78d28b7ab36fbd20',
    archiveFile: 'privacy-2026.10-v1.txt',
    effectiveDate: '2026-10-22', // Preserved metadata; pending formal owner sign-off
    isApprovedByOwner: false,
  },
};

/**
 * Historical Policy Registry
 * Preserves evidence integrity and verification for prior policy versions.
 */
export const HISTORICAL_POLICIES: Record<string, PolicyDefinition> = {
  'tos-2026.10-v1': {
    type: PolicyType.TERMS_OF_SERVICE,
    version: 'tos-2026.10-v1',
    hash: 'fa386a83b381373a9c52c006adb280867fce4e2cc259f037c6d2c3e94d0fb39c',
    archiveFile: 'tos-2026.10-v1.txt',
    effectiveDate: '2026-10-22',
    isApprovedByOwner: false,
  },
};

export const CURRENT_TOS_VERSION =
  ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE].version;
export const CURRENT_PRIVACY_VERSION =
  ACTIVE_POLICIES[PolicyType.PRIVACY_POLICY_NOTICE].version;

/**
 * Lookup helper for active or historical policy definitions.
 */
export function getPolicyDefinition(
  type: PolicyType,
  version?: string,
): PolicyDefinition | undefined {
  const active = ACTIVE_POLICIES[type as keyof typeof ACTIVE_POLICIES];
  if (!version || (active && active.version === version)) {
    return active;
  }
  const historical = HISTORICAL_POLICIES[version];
  if (historical && historical.type === type) {
    return historical;
  }
  return undefined;
}

export class PolicyArchiveIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolicyArchiveIntegrityError';
  }
}

/**
 * Returns all registered policy definitions (active and historical).
 */
export function getAllPolicyDefinitions(): PolicyDefinition[] {
  const active = Object.values(ACTIVE_POLICIES);
  const historical = Object.values(HISTORICAL_POLICIES);
  const map = new Map<string, PolicyDefinition>();
  for (const policy of [...active, ...historical]) {
    map.set(policy.version, policy);
  }
  return Array.from(map.values());
}
