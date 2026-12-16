const { query } = require('../config/db');
const gemini = require('../services/gemini');
const prompts = require('../services/prompts');
const { extractText } = require('../services/documentText');
const { generateAndSaveQuiz } = require('../services/quizService');
const { loadHistory, saveExchange } = require('./chatController');
const HttpError = require('../utils/httpError');
const { intParam } = require('../utils/params');
const { camelize, camelizeRows } = require('../utils/case');

const LIST_FIELDS = 'id, original_name, mime_type, size_bytes, char_count, summary IS NOT NULL AS has_summary, created_at';

async function findDocument(id, userId) {
  const { rows: [doc] } = await query('SELECT * FROM uploaded_documents WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!doc) throw new HttpError(404, 'Document not found');
  return doc;
}

exports.upload = async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a file to upload (field name "file")');
  const text = await extractText(req.file);
  const { rows: [doc] } = await query(
    `INSERT INTO uploaded_documents (user_id, original_name, mime_type, size_bytes, extracted_text, char_count)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${LIST_FIELDS}`,
    [req.user.id, req.file.originalname.slice(0, 255), req.file.mimetype, req.file.size, text, text.length]
  );
  res.status(201).json({ document: camelize(doc) });
};

exports.list = async (req, res) => {
  const { rows } = await query(`SELECT ${LIST_FIELDS} FROM uploaded_documents WHERE user_id = $1 ORDER BY created_at DESC`, [req.user.id]);
  res.json({ documents: camelizeRows(rows) });
};

exports.get = async (req, res) => {
  const { qa_conversation_id, ...doc } = await findDocument(intParam(req), req.user.id);
  res.json({ document: camelize(doc) });
};

exports.summarize = async (req, res) => {
  const doc = await findDocument(intParam(req), req.user.id);
  if (doc.summary && !req.body.force) {
    return res.json({ summary: doc.summary, keyPoints: doc.key_points, cached: true });
  }
  const data = await gemini.generateJSON(prompts.summaryPrompt(doc.extracted_text), { temperature: 0.4 });
  const summary = String(data.summary || '').trim();
  if (!summary) throw new HttpError(502, 'The AI returned an empty summary. Please try again.');
  const keyPoints = Array.isArray(data.keyPoints) ? data.keyPoints.filter((p) => typeof p === 'string').slice(0, 12) : [];
  await query('UPDATE uploaded_documents SET summary = $1, key_points = $2 WHERE id = $3', [summary, JSON.stringify(keyPoints), doc.id]);
  res.json({ summary, keyPoints, cached: false });
};

exports.generateQuiz = async (req, res) => {
  const doc = await findDocument(intParam(req), req.user.id);
  const quizId = await generateAndSaveQuiz({
    userId: req.user.id, content: doc.extracted_text, count: req.body.questionCount, difficulty: req.body.difficulty,
    sourceType: 'document', documentId: doc.id, fallbackTitle: `Quiz: ${doc.original_name}`,
  });
  res.status(201).json({ quizId });
};

exports.ask = async (req, res) => {
  const doc = await findDocument(intParam(req), req.user.id);
  const history = await loadHistory(req.user.id, doc.qa_conversation_id, 12);
  const answer = await gemini.chat(history, req.body.question, prompts.documentQaSystem(doc.original_name, doc.extracted_text), { temperature: 0.3 });
  const [question, reply] = await saveExchange({
    userId: req.user.id, conversationId: doc.qa_conversation_id, documentId: doc.id, question: req.body.question, answer,
  });
  res.status(201).json({ question, answer: reply });
};

exports.questions = async (req, res) => {
  const doc = await findDocument(intParam(req), req.user.id);
  const { rows } = await query(
    'SELECT id, role, content, created_at FROM chat_history WHERE document_id = $1 AND user_id = $2 ORDER BY id',
    [doc.id, req.user.id]
  );
  res.json({ messages: camelizeRows(rows) });
};

exports.remove = async (req, res) => {
  const { rowCount } = await query('DELETE FROM uploaded_documents WHERE id = $1 AND user_id = $2', [intParam(req), req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Document not found');
  res.status(204).end();
};
