const { ZodError } = require('zod');
const multer = require('multer');
const HttpError = require('../utils/httpError');
const config = require('../config/env');

function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Please check the highlighted fields',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? `File is too large. Maximum size is ${config.maxUploadMb} MB.` : err.message;
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });

  // PostgreSQL error codes
  if (err.code === '23505') return res.status(409).json({ error: 'A record with these details already exists' });
  if (err.code === '23503') return res.status(400).json({ error: 'Referenced record does not exist' });
  if (['22P02', '22007', '22008', '23514'].includes(err.code)) return res.status(400).json({ error: 'Invalid value in request' });
  if (err.code === 'ECONNREFUSED' || err.code === '3D000' || err.code === '28P01') {
    console.error('[db]', err.message);
    return res.status(503).json({ error: 'Database is unavailable. Check that PostgreSQL is running and DATABASE_URL is correct.' });
  }

  console.error(err);
  res.status(500).json({
    error: 'Something went wrong on our side. Please try again.',
    ...(config.nodeEnv !== 'production' ? { detail: err.message } : {}),
  });
}

module.exports = { notFound, errorHandler };
