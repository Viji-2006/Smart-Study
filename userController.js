const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { signToken } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { buildUpdate } = require('../utils/sql');
const { USER_FIELDS, publicUser } = require('./authController');

async function updateUser(userId, body, columnMap) {
  const { sets, values } = buildUpdate(body, columnMap, 2);
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  const { rows: [user] } = await query(
    `UPDATE users SET ${sets.join(', ')} WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [userId, ...values]
  );
  return publicUser(user);
}

exports.updateProfile = async (req, res) => {
  const user = await updateUser(req.user.id, req.body, {
    name: 'name', college: 'college', course: 'course', yearOfStudy: 'year_of_study', bio: 'bio',
  });
  res.json({ user });
};

exports.updateSettings = async (req, res) => {
  const user = await updateUser(req.user.id, req.body, {
    theme: 'theme', notifyEmail: 'notify_email', notifyReminders: 'notify_reminders',
  });
  res.json({ user });
};

exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const { rows: [row] } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    throw new HttpError(400, 'Current password is incorrect', [{ field: 'currentPassword', message: 'Incorrect password' }]);
  }
  const hash = await bcrypt.hash(newPassword, 12);
  const { rows: [user] } = await query(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [req.user.id, hash]
  );
  // Other devices are signed out; this one gets a fresh token.
  res.json({ message: 'Password updated', token: signToken(user), user: publicUser(user) });
};
