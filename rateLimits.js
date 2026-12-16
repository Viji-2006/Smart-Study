const { rateLimit } = require('express-rate-limit');

const make = (windowMs, limit, error) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error } });

module.exports = {
  authLimiter: make(15 * 60 * 1000, 30, 'Too many login attempts. Please wait a few minutes and try again.'),
  aiLimiter: make(60 * 1000, 20, 'You are sending AI requests too quickly. Please wait a moment.'),
};
