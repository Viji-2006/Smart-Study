const { query } = require('../config/db');
const gemini = require('../services/gemini');
const prompts = require('../services/prompts');
const HttpError = require('../utils/httpError');
const { intParam } = require('../utils/params');
const { buildUpdate } = require('../utils/sql');
const { camelize, camelizeRows } = require('../utils/case');

const sectionsToMarkdown = (sections) =>
  sections
    .map((s) => `## ${String(s.heading).trim()}\n${(Array.isArray(s.points) ? s.points : []).map((p) => `- ${String(p).trim()}`).join('\n')}`)
    .join('\n\n');

async function findNote(id, userId) {
  const { rows: [note] } = await query('SELECT * FROM study_notes WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!note) throw new HttpError(404, 'Note not found');
  return note;
}

exports.list = async (req, res) => {
  const { q } = req.valid.query;
  const params = [req.user.id];
  let filter = '';
  if (q) {
    params.push(`%${q}%`);
    filter = 'AND (title ILIKE $2 OR topic ILIKE $2 OR summary ILIKE $2)';
  }
  const { rows } = await query(
    `SELECT id, title, topic, source_type, summary, key_points, created_at, updated_at
     FROM study_notes WHERE user_id = $1 ${filter} ORDER BY updated_at DESC LIMIT 100`,
    params
  );
  res.json({ notes: camelizeRows(rows) });
};

exports.get = async (req, res) => {
  res.json({ note: camelize(await findNote(intParam(req), req.user.id)) });
};

exports.generate = async (req, res) => {
  const { topic, content, title } = req.body;
  const data = await gemini.generateJSON(prompts.notesPrompt({ topic, content }), { temperature: 0.5 });

  const sections = Array.isArray(data.sections) ? data.sections.filter((s) => s && s.heading) : [];
  const keyPoints = Array.isArray(data.keyPoints) ? data.keyPoints.filter((p) => typeof p === 'string' && p.trim()).slice(0, 12) : [];
  if (!sections.length && !data.summary) throw new HttpError(502, 'The AI returned empty notes. Please try again.');

  const finalTitle = String(title || data.title || topic || 'Untitled notes').slice(0, 200);
  const { rows: [note] } = await query(
    `INSERT INTO study_notes (user_id, title, topic, source_type, content, summary, key_points)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.user.id, finalTitle, topic ?? null, content ? 'content' : 'topic', sectionsToMarkdown(sections), String(data.summary || ''), JSON.stringify(keyPoints)]
  );
  res.status(201).json({ note: camelize(note) });
};

exports.create = async (req, res) => {
  const { title, topic, content, summary, keyPoints } = req.body;
  const { rows: [note] } = await query(
    `INSERT INTO study_notes (user_id, title, topic, source_type, content, summary, key_points)
     VALUES ($1, $2, $3, 'manual', $4, $5, $6) RETURNING *`,
    [req.user.id, title, topic ?? null, content, summary ?? null, JSON.stringify(keyPoints)]
  );
  res.status(201).json({ note: camelize(note) });
};

exports.update = async (req, res) => {
  const id = intParam(req);
  const body = { ...req.body, keyPoints: req.body.keyPoints && JSON.stringify(req.body.keyPoints) };
  const { sets, values } = buildUpdate(body, { title: 'title', topic: 'topic', content: 'content', summary: 'summary', keyPoints: 'key_points' }, 3);
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  const { rows: [note] } = await query(
    `UPDATE study_notes SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, req.user.id, ...values]
  );
  if (!note) throw new HttpError(404, 'Note not found');
  res.json({ note: camelize(note) });
};

exports.remove = async (req, res) => {
  const { rowCount } = await query('DELETE FROM study_notes WHERE id = $1 AND user_id = $2', [intParam(req), req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Note not found');
  res.status(204).end();
};
