const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');

function signToken(user) {
  return jwt.sign({ sub: user.id, tv: user.token_version }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

async function requireAuth(req, res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Authentication required');

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new HttpError(401, 'Your session has expired. Please log in again.');
    }

    // token_version lets logout / password change revoke previously issued tokens.
    const { rows } = await query('SELECT id, token_version FROM users WHERE id = $1', [payload.sub]);
    if (!rows[0] || rows[0].token_version !== payload.tv) {
      throw new HttpError(401, 'Your session is no longer valid. Please log in again.');
    }
    req.user = { id: rows[0].id };
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { signToken, requireAuth };
