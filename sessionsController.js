const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { intParam } = require('../utils/params');
const { camelize, camelizeRows } = require('../utils/case');

exports.list = async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM study_sessions WHERE user_id = $1 ORDER BY session_date DESC, created_at DESC LIMIT 100`,
    [req.user.id]
  );
  res.json({ sessions: camelizeRows(rows) });
};

exports.create = async (req, res) => {
  const { subject, topic, durationMinutes, sessionDate, notes } = req.body;
  if (sessionDate && sessionDate > new Date().toISOString().slice(0, 10)) {
    throw new HttpError(400, 'Study sessions cannot be logged in the future');
  }
  const { rows: [row] } = await query(
    `INSERT INTO study_sessions (user_id, subject, topic, duration_minutes, session_date, notes)
     VALUES ($1, $2, $3, $4, COALESCE($5::date, current_date), $6) RETURNING *`,
    [req.user.id, subject, topic ?? null, durationMinutes, sessionDate ?? null, notes ?? null]
  );
  res.status(201).json({ session: camelize(row) });
};

exports.remove = async (req, res) => {
  const { rowCount } = await query('DELETE FROM study_sessions WHERE id = $1 AND user_id = $2', [intParam(req), req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Study session not found');
  res.status(204).end();
};
