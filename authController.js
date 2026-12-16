const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { signToken } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { camelize } = require('../utils/case');

const USER_FIELDS =
  'id, name, email, college, course, year_of_study, bio, theme, notify_email, notify_reminders, token_version, created_at';

const publicUser = (row) => {
  const { tokenVersion, passwordHash, ...user } = camelize(row);
  return user;
};

exports.USER_FIELDS = USER_FIELDS;
exports.publicUser = publicUser;

exports.register = async (req, res) => {
  const { name, email, password, college, course } = req.body;
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows: [user] } = await query(
      `INSERT INTO users (name, email, password_hash, college, course)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_FIELDS}`,
      [name, email, hash, college ?? null, course ?? null]
    );
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
};

exports.login = async (req, res) => {
  const { email, password } = req.body;
  const { rows: [user] } = await query(`SELECT ${USER_FIELDS}, password_hash FROM users WHERE email = $1`, [email]);
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) throw new HttpError(401, 'Incorrect email or password');
  res.json({ token: signToken(user), user: publicUser(user) });
};

exports.me = async (req, res) => {
  const { rows: [user] } = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user.id]);
  if (!user) throw new HttpError(404, 'User not found');
  res.json({ user: publicUser(user) });
};

// Bumping token_version invalidates every token issued so far, so logout is real (not just client-side).
exports.logout = async (req, res) => {
  await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [req.user.id]);
  res.json({ message: 'Logged out' });
};
