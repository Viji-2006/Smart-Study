const { z } = require('zod');
const gemini = require('./gemini');
const prompts = require('./prompts');
const { withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');

const AiQuestion = z.object({
  question: z.string().trim().min(5),
  options: z.array(z.coerce.string().trim().min(1)).length(4),
  correctIndex: z.coerce.number().int().min(0).max(3),
  explanation: z.string().trim().default(''),
});

// Generates a quiz with Gemini, validates every question, and stores it. Returns the new quiz id.
async function generateAndSaveQuiz({ userId, topic, content, count, difficulty, sourceType, documentId = null, fallbackTitle }) {
  const data = await gemini.generateJSON(prompts.quizPrompt({ topic, content, count, difficulty }), { temperature: 0.6 });

  const questions = (Array.isArray(data.questions) ? data.questions : [])
    .map((q) => AiQuestion.safeParse(q))
    .filter((r) => r.success && new Set(r.data.options).size === 4)
    .map((r) => r.data)
    .slice(0, count);

  if (!questions.length) throw new HttpError(502, 'The AI returned an unusable quiz. Please try again.');

  const title = ((typeof data.title === 'string' && data.title.trim()) || fallbackTitle).slice(0, 200);

  return withTransaction(async (client) => {
    const { rows: [quiz] } = await client.query(
      `INSERT INTO quizzes (user_id, document_id, title, topic, source_type, difficulty, question_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [userId, documentId, title, topic || null, sourceType, difficulty, questions.length]
    );
    for (const [i, q] of questions.entries()) {
      await client.query(
        `INSERT INTO quiz_questions (quiz_id, position, question, options, correct_index, explanation)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [quiz.id, i + 1, q.question, JSON.stringify(q.options), q.correctIndex, q.explanation]
      );
    }
    return quiz.id;
  });
}

module.exports = { generateAndSaveQuiz };
