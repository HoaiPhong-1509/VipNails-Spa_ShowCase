import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as os from 'os';
import { Test, TestingModule } from '@nestjs/testing';
import { PoliciesService } from './policies.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACTIVE_POLICIES,
  HISTORICAL_POLICIES,
  getPolicyDefinition,
  getAllPolicyDefinitions,
  PolicyArchiveIntegrityError,
  PolicyType,
  CURRENT_TOS_VERSION,
  CURRENT_PRIVACY_VERSION,
} from './constants/policies.constant';

describe('Policy Archive & Integrity Verification', () => {
  // Stable absolute path resolution independent of working directory
  const archiveDir = path.resolve(__dirname, 'archive');

  it('should locate canonical policy archive directory', () => {
    expect(fs.existsSync(archiveDir)).toBe(true);
  });

  describe('Terms of Service Canonical Archive (v2 Active)', () => {
    const tosDef = ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE];
    const tosPath = path.resolve(archiveDir, tosDef.archiveFile);

    it('canonical file should exist and have valid structure', () => {
      expect(fs.existsSync(tosPath)).toBe(true);
      const content = fs.readFileSync(tosPath, 'utf8');
      expect(content.length).toBeGreaterThan(500);

      // Verify LF line endings (no carriage returns \r)
      expect(content).not.toContain('\r');

      // Verify standard version header format
      expect(content).toContain(`Version: ${tosDef.version}`);
      expect(content).toContain('VIP Nails & Spa — Terms of Service');
      expect(tosDef.version).toBe('tos-2026.10-v2');
    });

    it('should compute exact SHA-256 matching the active registry', () => {
      const buffer = fs.readFileSync(tosPath);
      const calculatedHash = crypto
        .createHash('sha256')
        .update(buffer)
        .digest('hex');

      expect(calculatedHash).toBe(tosDef.hash);
      expect(calculatedHash).toBe(
        'cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
      );
      expect(calculatedHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should contain verified business and cancellation policies', () => {
      const content = fs.readFileSync(tosPath, 'utf8');
      expect(content).toContain('123 Main Street');
      expect(content).toContain('(555) 010-0199');
      expect(content).toContain('hello@example.com');
      expect(content).toContain('example.com');

      // Critical negative checks: no invented fees or deadlines
      expect(content).toContain(
        'we do not currently charge cancellation or no-show fees',
      );
      expect(content).toContain('We do not enforce a fixed grace period');
      expect(content).not.toContain('24 hours');
      expect(content).not.toContain('$');
    });
  });

  describe('Terms of Service Historical Archive (v1 Preservation)', () => {
    const v1Def = HISTORICAL_POLICIES['tos-2026.10-v1'];
    const v1Path = path.resolve(archiveDir, v1Def.archiveFile);

    it('historical v1 file should exist and have valid structure', () => {
      expect(fs.existsSync(v1Path)).toBe(true);
      const content = fs.readFileSync(v1Path, 'utf8');
      expect(content.length).toBeGreaterThan(500);

      // Verify LF line endings
      expect(content).not.toContain('\r');

      // Verify header
      expect(content).toContain(`Version: ${v1Def.version}`);
      expect(content).toContain('VIP Nails & Spa — Terms of Service');
      expect(v1Def.version).toBe('tos-2026.10-v1');
    });

    it('should compute exact SHA-256 matching historical record 80d236b8...', () => {
      const buffer = fs.readFileSync(v1Path);
      const calculatedHash = crypto
        .createHash('sha256')
        .update(buffer)
        .digest('hex');

      expect(calculatedHash).toBe(v1Def.hash);
      expect(calculatedHash).toBe(
        'fa386a83b381373a9c52c006adb280867fce4e2cc259f037c6d2c3e94d0fb39c',
      );
    });

    it('should preserve unapproved state (isApprovedByOwner: false)', () => {
      expect(v1Def.isApprovedByOwner).toBe(false);
    });
  });

  describe('Privacy Policy Canonical Archive', () => {
    const privDef = ACTIVE_POLICIES[PolicyType.PRIVACY_POLICY_NOTICE];
    const privPath = path.resolve(archiveDir, privDef.archiveFile);

    it('canonical file should exist and have valid structure', () => {
      expect(fs.existsSync(privPath)).toBe(true);
      const content = fs.readFileSync(privPath, 'utf8');
      expect(content.length).toBeGreaterThan(1000);

      // Verify LF line endings (no carriage returns \r)
      expect(content).not.toContain('\r');

      // Verify standard version header format
      expect(content).toContain(`Version: ${privDef.version}`);
      expect(content).toContain('VIP Nails & Spa — Privacy Policy');
    });

    it('should compute exact SHA-256 matching the active registry', () => {
      const buffer = fs.readFileSync(privPath);
      const calculatedHash = crypto
        .createHash('sha256')
        .update(buffer)
        .digest('hex');

      expect(calculatedHash).toBe(privDef.hash);
      expect(calculatedHash).toBe(
        '34f042fe3ed4c2781b767ef3a907f0bf4bd3e21cfe683c9e78d28b7ab36fbd20',
      );
      expect(calculatedHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should contain verified disclosures and notice of inactive SMS', () => {
      const content = fs.readFileSync(privPath, 'utf8');
      expect(content).toContain('vip_admin_session');
      expect(content).toContain('vip_oauth_state');
      expect(content).toContain('vip_kiosk_session');

      // SMS inactive disclosure check
      expect(content).toContain(
        'Automated SMS text messaging is currently NOT integrated or active',
      );
      expect(content).toContain('STOP');
      expect(content).toContain('HELP');
    });
  });

  describe('Registry Consistency & Version Semantics', () => {
    it('version strings should follow standard convention [type]-[year].[month]-v[num]', () => {
      expect(CURRENT_TOS_VERSION).toMatch(/^tos-\d{4}\.\d{2}-v\d+$/);
      expect(CURRENT_TOS_VERSION).toBe('tos-2026.10-v2');
      expect(CURRENT_PRIVACY_VERSION).toMatch(/^privacy-\d{4}\.\d{2}-v\d+$/);
      expect(CURRENT_PRIVACY_VERSION).toBe('privacy-2026.10-v1');
    });

    it('should have 64-char lowercase hex hashes in registry', () => {
      for (const policy of Object.values(ACTIVE_POLICIES)) {
        expect(policy.hash).toMatch(/^[a-f0-9]{64}$/);
        expect(policy.version).toBeTruthy();
        expect(policy.archiveFile).toBeTruthy();
      }
      for (const policy of Object.values(HISTORICAL_POLICIES)) {
        expect(policy.hash).toMatch(/^[a-f0-9]{64}$/);
        expect(policy.version).toBeTruthy();
        expect(policy.archiveFile).toBeTruthy();
      }
    });

    it('getPolicyDefinition correctly resolves active and historical policies', () => {
      expect(getPolicyDefinition(PolicyType.TERMS_OF_SERVICE)?.version).toBe(
        'tos-2026.10-v2',
      );
      expect(
        getPolicyDefinition(PolicyType.TERMS_OF_SERVICE, 'tos-2026.10-v2')
          ?.hash,
      ).toBe(
        'cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
      );
      expect(
        getPolicyDefinition(PolicyType.TERMS_OF_SERVICE, 'tos-2026.10-v1')
          ?.hash,
      ).toBe(
        'fa386a83b381373a9c52c006adb280867fce4e2cc259f037c6d2c3e94d0fb39c',
      );
      expect(
        getPolicyDefinition(PolicyType.TERMS_OF_SERVICE, 'unknown-v99'),
      ).toBeUndefined();
    });
  });

  describe('Startup Policy Archive Integrity Gate (PoliciesService.onModuleInit & verifyArchiveIntegrity)', () => {
    let service: PoliciesService;
    let mockPrisma: PrismaService;
    let tempTestDir: string;

    beforeEach(() => {
      mockPrisma = {} as unknown as PrismaService;
      service = new PoliciesService(mockPrisma);
      tempTestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-gate-test-'));
    });

    afterEach(() => {
      jest.restoreAllMocks();
      if (fs.existsSync(tempTestDir)) {
        fs.rmSync(tempTestDir, { recursive: true, force: true });
      }
    });

    it('getAllPolicyDefinitions enumerates all active and historical policies', () => {
      const all = getAllPolicyDefinitions();
      expect(all.length).toBe(3);
      const versions = all.map((p) => p.version);
      expect(versions).toContain('tos-2026.10-v2');
      expect(versions).toContain('privacy-2026.10-v1');
      expect(versions).toContain('tos-2026.10-v1');
    });

    it('successfully verifies all registered policy archives against canonical repository files', () => {
      const result = service.verifyArchiveIntegrity();
      expect(result.verifiedCount).toBe(3);
      expect(result.verifiedPolicies).toEqual([
        'tos-2026.10-v2',
        'privacy-2026.10-v1',
        'tos-2026.10-v1',
      ]);
    });

    it('onModuleInit executes verifyArchiveIntegrity without throwing when files are intact', () => {
      expect(() => service.onModuleInit()).not.toThrow();
    });

    it('fails fast when a registered archive file is missing from the directory', () => {
      // In temp dir, none of the files exist
      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        PolicyArchiveIntegrityError,
      );
      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        /not found at resolved path/,
      );
    });

    it('fails fast with clear error message when an active policy archive is tampered with', () => {
      // Copy real files to temp dir, then tamper with tos-2026.10-v2.txt
      const realDir = path.resolve(__dirname, 'archive');
      for (const policy of getAllPolicyDefinitions()) {
        fs.copyFileSync(
          path.resolve(realDir, policy.archiveFile),
          path.resolve(tempTestDir, policy.archiveFile),
        );
      }
      // Tamper with active TOS v2 in temp directory
      fs.writeFileSync(
        path.resolve(tempTestDir, 'tos-2026.10-v2.txt'),
        'Tampered content without proper terms',
        'utf8',
      );

      let caughtError: PolicyArchiveIntegrityError | null = null;
      try {
        service.verifyArchiveIntegrity(tempTestDir);
      } catch (err: unknown) {
        if (err instanceof PolicyArchiveIntegrityError) {
          caughtError = err;
        }
      }

      expect(caughtError).toBeInstanceOf(PolicyArchiveIntegrityError);
      expect(caughtError?.message).toContain(
        "hash mismatch for policy version 'tos-2026.10-v2'",
      );
      expect(caughtError?.message).toContain(
        'Expected hash: cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
      );
      expect(caughtError?.message).toContain('calculated hash:');
      expect(caughtError?.message).toContain('tos-2026.10-v2.txt');
    });

    it('fails fast when a historical policy archive (tos-2026.10-v1) is missing or tampered with', () => {
      const realDir = path.resolve(__dirname, 'archive');
      for (const policy of getAllPolicyDefinitions()) {
        fs.copyFileSync(
          path.resolve(realDir, policy.archiveFile),
          path.resolve(tempTestDir, policy.archiveFile),
        );
      }
      // Tamper with historical v1 in temp directory
      fs.writeFileSync(
        path.resolve(tempTestDir, 'tos-2026.10-v1.txt'),
        'Tampered historical v1 content',
        'utf8',
      );

      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        "hash mismatch for policy version 'tos-2026.10-v1'",
      );
    });

    it('fails fast when an archive file cannot be read (e.g. read error)', () => {
      // In temp dir, create a directory with the archive filename so fs.readFileSync throws EISDIR
      const unreadablePath = path.join(tempTestDir, 'tos-2026.10-v2.txt');
      fs.mkdirSync(unreadablePath);

      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        PolicyArchiveIntegrityError,
      );
      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        /cannot read archive file/,
      );
    });

    it('startup failure propagates out of onModuleInit without being swallowed', () => {
      jest.spyOn(service, 'verifyArchiveIntegrity').mockImplementation(() => {
        throw new PolicyArchiveIntegrityError(
          'Simulated critical startup verification failure',
        );
      });

      expect(() => service.onModuleInit()).toThrow(
        new PolicyArchiveIntegrityError(
          'Simulated critical startup verification failure',
        ),
      );
    });

    it('resolves path deterministically with forward and backward slash separators', () => {
      const p1 = service.resolveArchivePath('tos-2026.10-v2.txt');
      expect(fs.existsSync(p1)).toBe(true);

      const customForward = tempTestDir.replace(/\\/g, '/');
      const pForward = service.resolveArchivePath(
        'tos-2026.10-v2.txt',
        customForward,
      );
      expect(path.normalize(pForward)).toBe(
        path.normalize(path.join(tempTestDir, 'tos-2026.10-v2.txt')),
      );
    });

    it('NestJS TestingModule initialization fails when onModuleInit rejects', async () => {
      const failingService = new PoliciesService(mockPrisma);
      jest
        .spyOn(failingService, 'verifyArchiveIntegrity')
        .mockImplementation(() => {
          throw new PolicyArchiveIntegrityError(
            'Module bootstrap blocked by gate',
          );
        });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          { provide: PoliciesService, useValue: failingService },
          { provide: PrismaService, useValue: mockPrisma },
        ],
      }).compile();

      await expect(module.init()).rejects.toThrow(PolicyArchiveIntegrityError);
    });

    it('strictly resolves co-located archive without silent fallback to source tree when missing', () => {
      // In tempTestDir (simulating an isolated production dist directory missing a file),
      // resolveArchivePath must point directly to tempTestDir/tos-2026.10-v2.txt
      // and NOT fall back to src/policies/archive
      const resolved = service.resolveArchivePath(
        'tos-2026.10-v2.txt',
        tempTestDir,
      );
      expect(path.normalize(resolved)).toBe(
        path.normalize(path.join(tempTestDir, 'tos-2026.10-v2.txt')),
      );
      expect(fs.existsSync(resolved)).toBe(false);

      expect(() => service.verifyArchiveIntegrity(tempTestDir)).toThrow(
        `Policy archive integrity check failed: archive file for policy version 'tos-2026.10-v2' not found at resolved path: ${resolved}`,
      );
    });

    it('remains completely independent of process.cwd()', () => {
      const origCwd = process.cwd();
      try {
        process.chdir(tempTestDir);
        // resolveArchivePath should still resolve to canonical co-located archive, not relative to cwd
        const resolved = service.resolveArchivePath('tos-2026.10-v2.txt');
        expect(fs.existsSync(resolved)).toBe(true);
        expect(resolved).not.toContain(tempTestDir);
        expect(() => service.verifyArchiveIntegrity()).not.toThrow();
      } finally {
        process.chdir(origCwd);
      }
    });

    it('verifies actual built production dist assets when dist directory is present', () => {
      const distDir = path.resolve(__dirname, '../../dist/policies/archive');
      if (fs.existsSync(distDir)) {
        const result = service.verifyArchiveIntegrity(distDir);
        expect(result.verifiedCount).toBe(3);
        expect(result.verifiedPolicies).toEqual([
          'tos-2026.10-v2',
          'privacy-2026.10-v1',
          'tos-2026.10-v1',
        ]);
      }
    });
  });
});
