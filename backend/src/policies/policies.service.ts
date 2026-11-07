import {
  Injectable,
  BadRequestException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Prisma, PolicyType, AgreementSource } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACTIVE_POLICIES,
  CURRENT_TOS_VERSION,
  POLICY_RETENTION_YEARS,
  PolicyDefinition,
  PolicyArchiveIntegrityError,
  getAllPolicyDefinitions,
} from './constants/policies.constant';

@Injectable()
export class PoliciesService implements OnModuleInit {
  private readonly logger = new Logger(PoliciesService.name);

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.verifyArchiveIntegrity();
  }

  resolveArchivePath(archiveFile: string, customBaseDir?: string): string {
    if (customBaseDir) {
      return path.resolve(customBaseDir, archiveFile);
    }

    // Co-located resolution: in development, resolves to src/policies/archive.
    // In production (compiled dist / Docker), resolves strictly to dist/policies/archive.
    // Strictly no fallback to source tree, preventing silent masking of missing or invalid production artifacts.
    return path.resolve(__dirname, 'archive', archiveFile);
  }

  verifyArchiveIntegrity(customBaseDir?: string): {
    verifiedCount: number;
    verifiedPolicies: string[];
  } {
    const policies = getAllPolicyDefinitions();
    if (!policies || policies.length === 0) {
      throw new PolicyArchiveIntegrityError(
        'Policy archive integrity check failed: No policy definitions found in registry.',
      );
    }

    const verifiedPolicies: string[] = [];

    for (const policy of policies) {
      const resolvedPath = this.resolveArchivePath(
        policy.archiveFile,
        customBaseDir,
      );

      if (!fs.existsSync(resolvedPath)) {
        throw new PolicyArchiveIntegrityError(
          `Policy archive integrity check failed: archive file for policy version '${policy.version}' not found at resolved path: ${resolvedPath}`,
        );
      }

      let fileBuffer: Buffer;
      try {
        fileBuffer = fs.readFileSync(resolvedPath);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        throw new PolicyArchiveIntegrityError(
          `Policy archive integrity check failed: cannot read archive file for policy version '${policy.version}' at path: ${resolvedPath}. Reason: ${message}`,
        );
      }

      const calculatedHash = crypto
        .createHash('sha256')
        .update(fileBuffer)
        .digest('hex');

      if (calculatedHash !== policy.hash) {
        throw new PolicyArchiveIntegrityError(
          `Policy archive integrity check failed: hash mismatch for policy version '${policy.version}' at path: ${resolvedPath}. Expected hash: ${policy.hash}, calculated hash: ${calculatedHash}`,
        );
      }

      verifiedPolicies.push(policy.version);
    }

    this.logger.log(
      `Policy archive integrity verified: ${verifiedPolicies.length} policy archive(s) passed SHA-256 validation (${verifiedPolicies.join(', ')}).`,
    );

    return {
      verifiedCount: verifiedPolicies.length,
      verifiedPolicies,
    };
  }

  getActivePolicy(
    type: PolicyType = PolicyType.TERMS_OF_SERVICE,
  ): PolicyDefinition {
    const policy = (
      ACTIVE_POLICIES as unknown as Record<PolicyType, PolicyDefinition>
    )[type];
    if (!policy) {
      throw new BadRequestException(`Unknown policy type: ${type}`);
    }
    return policy;
  }

  computeRetentionDate(fromUtc: Date = new Date()): Date {
    const retainUntil = new Date(fromUtc.getTime());
    retainUntil.setUTCFullYear(
      retainUntil.getUTCFullYear() + POLICY_RETENTION_YEARS,
    );
    return retainUntil;
  }

  canonicalize(val: unknown): string {
    if (val === null) return 'null';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        throw new BadRequestException(
          `Invalid numeric value in payload: ${val}`,
        );
      }
      return JSON.stringify(val);
    }
    if (typeof val === 'string') {
      return JSON.stringify(val);
    }
    if (
      typeof val === 'function' ||
      typeof val === 'symbol' ||
      val === undefined
    ) {
      throw new BadRequestException(
        `Unsupported or undefined data in payload: ${typeof val}`,
      );
    }
    if (Array.isArray(val)) {
      const items = val.map((item) => this.canonicalize(item));
      return `[${items.join(',')}]`;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const sortedKeys = Object.keys(obj).sort();
      const pairs = sortedKeys.map((key) => {
        return `${JSON.stringify(key)}:${this.canonicalize(obj[key])}`;
      });
      return `{${pairs.join(',')}}`;
    }
    throw new BadRequestException(`Unsupported payload type: ${typeof val}`);
  }

  computePayloadHash(payload: Record<string, unknown>): string {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Payload must be a non-null object');
    }
    const canonicalString = this.canonicalize(payload);
    return crypto
      .createHash('sha256')
      .update(canonicalString, 'utf8')
      .digest('hex');
  }

  verifyConsent(dto: {
    acceptedTerms?: boolean;
    clientPolicyVersion?: string;
    policyType?: PolicyType;
  }): {
    version: string;
    hash: string;
    retainUntil: Date;
    effectiveDate: string;
  } {
    const policyType = dto.policyType || PolicyType.TERMS_OF_SERVICE;
    const activePolicy = this.getActivePolicy(policyType);

    if (dto.acceptedTerms !== true) {
      throw new BadRequestException(
        'Terms of Service must be accepted to proceed',
      );
    }

    if (
      typeof dto.clientPolicyVersion !== 'string' ||
      !dto.clientPolicyVersion.trim()
    ) {
      throw new BadRequestException(
        `clientPolicyVersion is required and must be a non-empty string. Current version is ${activePolicy.version}.`,
      );
    }

    if (dto.clientPolicyVersion.trim() !== activePolicy.version) {
      throw new BadRequestException(
        `Policy version mismatch. Current version is ${activePolicy.version}. Please reload and review the current policy.`,
      );
    }

    return {
      version: activePolicy.version,
      hash: activePolicy.hash,
      retainUntil: this.computeRetentionDate(),
      effectiveDate: activePolicy.effectiveDate,
    };
  }

  async recordAgreement(
    tx: Prisma.TransactionClient,
    data: {
      customerId: string;
      appointmentId?: string;
      source: AgreementSource;
      policyType?: PolicyType;
      ipAddress?: string;
      userAgent?: string;
      kioskDeviceId?: string;
      createdAt?: Date;
    },
  ) {
    const policyType = data.policyType || PolicyType.TERMS_OF_SERVICE;
    const activePolicy = this.getActivePolicy(policyType);
    const createdAt = data.createdAt || new Date();
    const retainUntil = this.computeRetentionDate(createdAt);

    return tx.policyAgreement.create({
      data: {
        policyType,
        policyVersion: activePolicy.version,
        policyHash: activePolicy.hash,
        source: data.source,
        customerId: data.customerId,
        appointmentId: data.appointmentId,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        kioskDeviceId: data.kioskDeviceId,
        createdAt,
        retainUntil,
      },
    });
  }

  async hasActiveTermsConsent(
    db: PrismaService | Prisma.TransactionClient,
    customerId: string,
  ): Promise<boolean> {
    if (!customerId) return false;
    const count = await db.policyAgreement.count({
      where: {
        customerId,
        policyType: PolicyType.TERMS_OF_SERVICE,
        policyVersion: CURRENT_TOS_VERSION,
      },
    });
    return count > 0;
  }

  async hasAppointmentTermsConsent(
    db: PrismaService | Prisma.TransactionClient,
    appointmentId: string,
  ): Promise<boolean> {
    if (!appointmentId) return false;
    const count = await db.policyAgreement.count({
      where: {
        appointmentId,
        policyType: PolicyType.TERMS_OF_SERVICE,
        policyVersion: CURRENT_TOS_VERSION,
      },
    });
    return count > 0;
  }

  async hasAppointmentOrCustomerConsent(
    db: PrismaService | Prisma.TransactionClient,
    appointmentId: string,
    customerId?: string | null,
  ): Promise<boolean> {
    if (
      appointmentId &&
      (await this.hasAppointmentTermsConsent(db, appointmentId))
    ) {
      return true;
    }
    if (customerId && (await this.hasActiveTermsConsent(db, customerId))) {
      return true;
    }
    return false;
  }
}
