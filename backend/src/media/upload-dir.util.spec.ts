import * as path from 'path';
import { resolveUploadDir } from './upload-dir.util';

describe('resolveUploadDir', () => {
  it('uses explicit relative UPLOAD_DIR with whitespace trimmed', () => {
    const cwd = '/opt/render/project/src/backend';
    expect(resolveUploadDir('  ./custom-uploads  ', cwd, 'linux')).toBe(
      path.resolve(cwd, './custom-uploads'),
    );
  });

  it('uses explicit absolute UPLOAD_DIR', () => {
    const absoluteDir = path.resolve('/var/data/uploads');
    expect(
      resolveUploadDir(`  ${absoluteDir}  `, '/opt/render/project', 'linux'),
    ).toBe(absoluteDir);
  });

  it('resolves to /app/uploads on linux when cwd is /app (Docker compatibility)', () => {
    expect(resolveUploadDir(undefined, '/app', 'linux')).toBe(
      path.resolve('/app', 'uploads'),
    );
  });

  it('resolves relative to cwd on linux when UPLOAD_DIR is empty/unset (Render native Node)', () => {
    const cwd = '/opt/render/project/src/backend';
    expect(resolveUploadDir('', cwd, 'linux')).toBe(
      path.resolve(cwd, 'uploads'),
    );
    expect(resolveUploadDir('   ', cwd, 'linux')).toBe(
      path.resolve(cwd, 'uploads'),
    );
  });

  it('resolves ../uploads relative to cwd on win32 when UPLOAD_DIR is unset', () => {
    const cwd = path.resolve('D:\\workspace\\backend');
    expect(resolveUploadDir(undefined, cwd, 'win32')).toBe(
      path.resolve(cwd, '../uploads'),
    );
  });
});
