import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const host = process.env.HOST || '127.0.0.1';
const isLoopbackHost = host === '127.0.0.1' || host === '::1' || host === 'localhost';

export const config = {
  host,
  port: parseInt(process.env.PORT || '3334', 10),
  hubRoot: process.env.HUB_ROOT
    ? resolve(process.env.HUB_ROOT)
    : resolve(__dirname, '..', '..'),
  workspaceRoot: process.env.WORKSPACE_ROOT
    ? resolve(process.env.WORKSPACE_ROOT)
    : resolve(__dirname, '..', '..', '..'),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:3333')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  bodyLimit: process.env.BODY_LIMIT || '1mb',
  llmTimeout: parseInt(process.env.LLM_TIMEOUT || '60000', 10),
  maxRunningApps: parseInt(process.env.MAX_RUNNING_APPS || '5', 10),
  terminalEnabled: process.env.TERMINAL_ENABLED
    ? process.env.TERMINAL_ENABLED === 'true'
    : isLoopbackHost,

  // Auth — optional (disabled by default for local dev)
  authEnabled: process.env.AUTH_ENABLED === 'true',
  jwtSecret: process.env.JWT_SECRET || 'arqitekt-local-dev-secret-not-for-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',

  // GitHub OAuth (only needed when authEnabled=true)
  githubClientId: process.env.GITHUB_CLIENT_ID || '',
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || '',
  githubCallbackUrl: process.env.GITHUB_CALLBACK_URL || 'http://localhost:3334/api/auth/github/callback',

  // Generic OIDC provider (optional alternative to GitHub OAuth)
  oidcEnabled: process.env.OIDC_ENABLED === 'true',
  oidcIssuer: process.env.OIDC_ISSUER || '',
  oidcClientId: process.env.OIDC_CLIENT_ID || '',
  oidcClientSecret: process.env.OIDC_CLIENT_SECRET || '',
  oidcCallbackUrl: process.env.OIDC_CALLBACK_URL || 'http://localhost:3334/api/auth/oidc/callback',
  oidcScopes: process.env.OIDC_SCOPES || 'openid profile email',

  // SMTP email (optional — for notification emails)
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || 'ARQITEKT <noreply@arqitekt.dev>',

  // Public URL (for redirects after OAuth)
  publicUrl: process.env.PUBLIC_URL || 'http://localhost:5173',
} as const;
