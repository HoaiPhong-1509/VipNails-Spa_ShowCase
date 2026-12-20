import * as path from 'path';

export function resolveUploadDir(
  envUploadDir: string | undefined = process.env.UPLOAD_DIR,
  cwd: string = process.cwd(),
  platform: NodeJS.Platform = process.platform,
): string {
  const trimmed = envUploadDir?.trim();
  if (trimmed) {
    return path.resolve(cwd, trimmed);
  }
  return path.resolve(cwd, platform === 'win32' ? '../uploads' : 'uploads');
}
