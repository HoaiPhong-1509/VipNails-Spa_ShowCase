import * as path from 'path';

// Automatically load environment variables from root/local .env when running in development outside Docker
if (typeof process.loadEnvFile === 'function') {
  for (const envCandidate of [
    path.resolve(process.cwd(), 'backend/.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../.env'),
    path.resolve(__dirname, '../../.env'),
  ]) {
    try {
      process.loadEnvFile(envCandidate);
    } catch {
      // Ignore if file doesn't exist
    }
  }
}
