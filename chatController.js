const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const gemini = require('../services/gemini');
const { TUTOR_SYSTEM } = require('../services/prompts');
const HttpError = require('../utils/httpError');
const { uuidParam } = require('../utils/params');
const { camelizeRows } = require('../utils/case');

const HISTORY_LIMIT = 20; // messages of context sent to Gemini

// Loads the most recent messages of a thread in chronological order, starting with a user turn.
async function loadHistory(userId, conversationId, limit = HISTORY_LIMIT) {
  const { rows } = await query(
    `SELECT role, content FROM chat_history WHERE user_id = $1 AND conversation_id = $2
     ORDER BY id DESC LIMIT $3`,
    [userId, conversationId, limit]
  );
  const history = rows.reverse();
  while (history.length && history[0].role !== 'user') history.shift();
  return history;
}

async function saveExchange({ userId, conversationId, documentId = null, question, answer }) {
  return withTransaction(async (client) => {
    const insert = `INSERT INTO chat_history (user_id, conversation_id, document_id, role, content)
                    VALUES ($1, $2, $3, $4, $5) RETURNING id, role, content, created_at`;
    const u = await client.query(insert, [userId, conversationId, documentId, 'user', question]);
    const m = await client.query(insert, [userId, conversationId, documentId, 'model', answer]);
    return camelizeRows([u.rows[0], m.rows[0]]);
  });
}

exports.loadHistory = loadHistory;
exports.saveExchange = saveExchange;

exports.listConversations = async (req, res) => {
  const { rows } = await query(
    `SELECT conversation_id,
            (array_agg(content ORDER BY id) FILTER (WHERE role = 'user'))[1] AS title,
            COUNT(*)::int AS message_count,
            MIN(created_at) AS started_at,
            MAX(created_at) AS last_message_at
     FROM chat_history WHERE user_id = $1 AND document_id IS NULL
     GROUP BY conversation_id ORDER BY last_message_at DESC LIMIT 50`,
    [req.user.id]
  );
  res.json({
    conversations: camelizeRows(rows).map((c) => ({ ...c, title: (c.title || 'New conversation').slice(0, 80) })),
  });
};

exports.getConversation = async (req, res) => {
  const conversationId = uuidParam(req, 'conversationId');
  const { rows } = await query(
    `SELECT id, role, content, created_at FROM chat_history
     WHERE user_id = $1 AND conversation_id = $2 AND document_id IS NULL ORDER BY id`,
    [req.user.id, conversationId]
  );
  if (!rows.length) throw new HttpError(404, 'Conversation not found');
  res.json({ conversationId, messages: camelizeRows(rows) });
};

exports.sendMessage = async (req, res) => {
  const { message } = req.body;
  let { conversationId } = req.body;
  let history = [];

  if (conversationId) {
    history = await loadHistory(req.user.id, conversationId);
    if (!history.length) throw new HttpError(404, 'Conversation not found');
  } else {
    conversationId = crypto.randomUUID();
  }

  const reply = await gemini.chat(history, message, TUTOR_SYSTEM, { temperature: 0.7 });
  // Saved only after the AI succeeds, so failed requests don't leave half-finished threads.
  const [userMessage, modelMessage] = await saveExchange({ userId: req.user.id, conversationId, question: message, answer: reply });
  res.status(201).json({ conversationId, userMessage, reply: modelMessage });
};

exports.deleteConversation = async (req, res) => {
  const { rowCount } = await query(
    'DELETE FROM chat_history WHERE user_id = $1 AND conversation_id = $2 AND document_id IS NULL',
    [req.user.id, uuidParam(req, 'conversationId')]
  );
  if (!rowCount) throw new HttpError(404, 'Conversation not found');
  res.status(204).end();
};
