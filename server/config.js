import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  root,
  port: Number(process.env.PORT || 4000),
  isProd: process.env.NODE_ENV === 'production',
  dataDir: path.resolve(root, process.env.DATA_DIR || 'data'),
  dbFile: process.env.DB_FILE || 'studyflow.db',
  appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT || 4000}`,
  // AI: the key stays on the server. Never sent to the browser.
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  // Explicit base URL so an ANTHROPIC_BASE_URL meant for another tool never redirects app traffic.
  anthropicBaseURL: process.env.STUDYFLOW_ANTHROPIC_BASE_URL || 'https://api.anthropic.com',
  model: process.env.STUDYFLOW_MODEL || 'claude-opus-5-5',
  smtp: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || 'StudyFlow AI <no-reply@studyflow.local>',
  adminEmail: (process.env.ADMIN_EMAIL || '').toLowerCase(),
  // Who may create an account: empty = anyone; otherwise a comma-separated list of emails (or @domain.com entries).
  allowedEmails: (process.env.ALLOWED_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean),
  sessionDays: 30,
  // Behind a hosting proxy (Render, Railway, Fly…) set TRUST_PROXY=1 so client IPs (rate limits, audit log) are real.
  trustProxy: process.env.TRUST_PROXY ? (/^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY) : 'loopback',
};
export const aiEnabled = () => Boolean(config.anthropicKey);
