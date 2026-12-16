const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { intParam } = require('../utils/params');
const { buildUpdate } = require('../utils/sql');
const { camelize, camelizeRows } = require('../utils/case');

const COLUMNS = {
  subject: 'subject', topic: 'topic', description: 'description', taskType: 'task_type',
  taskDate: 'task_date', dueDate: 'due_date', priority: 'priority', status: 'status',
};

exports.list = async (req, res) => {
  const { status, type, from, to } = req.valid.query;
  const where = ['user_id = $1'];
  const params = [req.user.id];
  const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  if (status) add('status = ?', status);
  if (type) add('task_type = ?', type);
  if (from) add('COALESCE(task_date, due_date::date) >= ?::date', from);
  if (to) add('COALESCE(task_date, due_date::date) <= ?::date', to);

  const { rows } = await query(
    `SELECT * FROM study_tasks WHERE ${where.join(' AND ')}
     ORDER BY status DESC, COALESCE(due_date, task_date::timestamptz) NULLS LAST, priority = 'high' DESC, created_at
     LIMIT 300`,
    params
  );
  const { rows: [counts] } = await query(
    `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
     FROM study_tasks WHERE user_id = $1`, [req.user.id]
  );
  res.json({
    tasks: camelizeRows(rows),
    progress: { ...counts, percent: counts.total ? Math.round((counts.completed / counts.total) * 100) : 0 },
  });
};

exports.create = async (req, res) => {
  const b = req.body;
  if (b.taskType === 'exam' && !b.dueDate) throw new HttpError(400, 'Exams need a date and time', [{ field: 'dueDate', message: 'Required for exams' }]);
  const { rows: [task] } = await query(
    `INSERT INTO study_tasks (user_id, subject, topic, description, task_type, task_date, due_date, priority)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.user.id, b.subject, b.topic ?? null, b.description ?? null, b.taskType, b.taskDate ?? null, b.dueDate ?? null, b.priority]
  );
  res.status(201).json({ task: camelize(task) });
};

exports.update = async (req, res) => {
  const id = intParam(req);
  const { sets, values } = buildUpdate(req.body, COLUMNS, 3);
  if (req.body.status === 'completed') sets.push('completed_at = COALESCE(completed_at, now())');
  if (req.body.status === 'pending') sets.push('completed_at = NULL');
  if (!sets.length) throw new HttpError(400, 'Nothing to update');

  const { rows: [task] } = await query(
    `UPDATE study_tasks SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, req.user.id, ...values]
  );
  if (!task) throw new HttpError(404, 'Task not found');
  res.json({ task: camelize(task) });
};

exports.remove = async (req, res) => {
  const { rowCount } = await query('DELETE FROM study_tasks WHERE id = $1 AND user_id = $2', [intParam(req), req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Task not found');
  res.status(204).end();
};
