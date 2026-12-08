import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeJwtFallback = crypto.randomBytes(32).toString('hex');

function resolveCliPort(): number | null {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const n = Number(args[i + 1]);
      if (Number.isInteger(n) && n > 0) return n;
    } else if (args[i]?.startsWith('--port=')) {
      const n = Number(args[i].split('=')[1]);
      if (Number.isInteger(n) && n > 0) return n;
    }
  }
  return null;
}

const cliPort = resolveCliPort();
const nodeEnv = process.env.NODE_ENV || 'development';

export const config = {
  port:
    cliPort ??
    (nodeEnv === 'production' ? Number(process.env.PORT) || 3000 : 3000),
  nodeEnv,
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  corsOrigin: process.env.CORS_ORIGIN || '',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || runtimeJwtFallback,
  adminEmail: (process.env.ADMIN_EMAIL || '').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  supportWhatsapp: (process.env.SUPPORT_WHATSAPP || '919876543210').replace(/\D/g, ''),
  supportEmail: process.env.SUPPORT_EMAIL || 'support@gharzy.in',
  businessAddress:
    process.env.BUSINESS_ADDRESS ||
    'Gharzy Home Essentials, 24 Indiranagar 100ft Road, Bengaluru, Karnataka 560038, India',
  grievanceOfficerName: process.env.GRIEVANCE_OFFICER_NAME || 'Ananya Deshmukh',
  grievanceOfficerEmail: process.env.GRIEVANCE_OFFICER_EMAIL || 'grievance@gharzy.in',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || 'Gharzy Orders <orders@gharzy.in>',
  scrapingDogApiKey: (process.env.SCRAPINGDOG_API_KEY || '').trim(),
};
