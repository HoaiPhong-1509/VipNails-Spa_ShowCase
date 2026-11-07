/**
 * VIP NAILS & SPA — Policy Constants & Registry (Showcase Version)
 *
 * Defines canonical showcase policy versions, cryptographic SHA-256 hashes,
 * and archive references for audit evidence verification.
 *
 * Note: These values identify demonstration archive content in the repository;
 * they do not themselves constitute operational legal advice.
 */

export enum PolicyType {
  TERMS_OF_SERVICE = 'TERMS_OF_SERVICE',
  PRIVACY_POLICY_NOTICE = 'PRIVACY_POLICY_NOTICE',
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
  isApprovedByOwner: boolean;
}

export const POLICY_RETENTION_YEARS = 5;

export const ACTIVE_POLICIES: Record<
  PolicyType.TERMS_OF_SERVICE | PolicyType.PRIVACY_POLICY_NOTICE,
  PolicyDefinition
> = {
  [PolicyType.TERMS_OF_SERVICE]: {
    type: PolicyType.TERMS_OF_SERVICE,
    version: 'showcase-terms-v1',
    hash: '1b03ca32c31e8febd4eb58d969c7726524d5479e894a426126b4aa02cc52dac2',
    archiveFile: 'showcase-terms-v1.txt',
    effectiveDate: '2026-11-01',
    isApprovedByOwner: false,
  },
  [PolicyType.PRIVACY_POLICY_NOTICE]: {
    type: PolicyType.PRIVACY_POLICY_NOTICE,
    version: 'showcase-privacy-v1',
    hash: '1d34acf8e5d1aca8a3f5a9abe7f01824e97ae693097b1c12be7994d1146ed10e',
    archiveFile: 'showcase-privacy-v1.txt',
    effectiveDate: '2026-11-01',
    isApprovedByOwner: false,
  },
};

export const CURRENT_TOS_VERSION =
  ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE].version;
export const CURRENT_PRIVACY_VERSION =
  ACTIVE_POLICIES[PolicyType.PRIVACY_POLICY_NOTICE].version;

export function getAllPolicyDefinitions(): PolicyDefinition[] {
  return Object.values(ACTIVE_POLICIES);
}

export function getPolicyDefinition(
  type: PolicyType,
  version?: string,
): PolicyDefinition | undefined {
  const active = ACTIVE_POLICIES[type];
  if (!version || (active && active.version === version)) {
    return active;
  }
  return undefined;
}

export class PolicyArchiveIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolicyArchiveIntegrityError';
  }
}
