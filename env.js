const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const missing = ['DATABASE_URL', 'JWT_SECRET'].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}.\nCopy .env.example to backend/.env and fill them in.`);
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) console.warn('[warn] JWT_SECRET should be at least 32 characters.');
if (!process.env.GEMINI_API_KEY) console.warn('[warn] GEMINI_API_KEY is not set — AI endpoints will return 503 until it is configured.');

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 10,
};
