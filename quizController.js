const { query } = require('../config/db');
const { generateAndSaveQuiz } = require('../services/quizService');
const HttpError = require('../utils/httpError');
const { intParam } = require('../utils/params');
const { camelize, camelizeRows } = require('../utils/case');

async function findQuiz(id, userId) {
  const { rows: [quiz] } = await query('SELECT * FROM quizzes WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!quiz) throw new HttpError(404, 'Quiz not found');
  return quiz;
}

const loadQuestions = (quizId) =>
  query('SELECT id, position, question, options, correct_index, explanation FROM quiz_questions WHERE quiz_id = $1 ORDER BY position', [quizId]).then((r) => r.rows);

function gradeAnswers(questions, answers) {
  const chosen = new Map(answers.map((a) => [a.questionId, a.selectedIndex]));
  let score = 0;
  const results = questions.map((q) => {
    const selectedIndex = chosen.has(q.id) ? chosen.get(q.id) : null;
    const isCorrect = selectedIndex === q.correct_index;
    if (isCorrect) score += 1;
    return {
      questionId: q.id, position: q.position, question: q.question, options: q.options,
      selectedIndex, correctIndex: q.correct_index, isCorrect, explanation: q.explanation,
    };
  });
  return { score, results };
}

exports.list = async (req, res) => {
  const { rows } = await query(
    `SELECT q.id, q.title, q.topic, q.source_type, q.difficulty, q.question_count, q.document_id, q.created_at,
            COUNT(a.id)::int AS attempt_count, MAX(a.percentage)::float AS best_percentage, MAX(a.completed_at) AS last_attempt_at
     FROM quizzes q LEFT JOIN quiz_attempts a ON a.quiz_id = q.id
     WHERE q.user_id = $1 GROUP BY q.id ORDER BY q.created_at DESC LIMIT 100`,
    [req.user.id]
  );
  res.json({ quizzes: camelizeRows(rows) });
};

exports.generate = async (req, res) => {
  const { topic, content, questionCount, difficulty } = req.body;
  const quizId = await generateAndSaveQuiz({
    userId: req.user.id, topic, content, count: questionCount, difficulty,
    sourceType: content ? 'content' : 'topic',
    fallbackTitle: topic ? `${topic} Quiz` : 'Practice Quiz',
  });
  res.status(201).json({ quizId });
};

// Questions are returned WITHOUT answers; answers are revealed only after submission.
exports.get = async (req, res) => {
  const quiz = await findQuiz(intParam(req), req.user.id);
  const questions = (await loadQuestions(quiz.id)).map(({ id, position, question, options }) => ({ id, position, question, options }));
  res.json({ quiz: camelize(quiz), questions });
};

exports.submit = async (req, res) => {
  const quiz = await findQuiz(intParam(req), req.user.id);
  const questions = await loadQuestions(quiz.id);
  const { score, results } = gradeAnswers(questions, req.body.answers);
  const { rows: [attempt] } = await query(
    `INSERT INTO quiz_attempts (quiz_id, user_id, answers, score, total, time_taken_seconds)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, score, total, percentage::float, time_taken_seconds, completed_at`,
    [quiz.id, req.user.id, JSON.stringify(results.map((r) => ({ questionId: r.questionId, selectedIndex: r.selectedIndex }))),
     score, questions.length, req.body.timeTakenSeconds ?? null]
  );
  res.status(201).json({ attempt: camelize(attempt), results });
};

exports.getAttempt = async (req, res) => {
  const quiz = await findQuiz(intParam(req), req.user.id);
  const { rows: [attempt] } = await query(
    `SELECT id, answers, score, total, percentage::float, time_taken_seconds, completed_at
     FROM quiz_attempts WHERE id = $1 AND quiz_id = $2 AND user_id = $3`,
    [intParam(req, 'attemptId'), quiz.id, req.user.id]
  );
  if (!attempt) throw new HttpError(404, 'Attempt not found');
  const { results } = gradeAnswers(await loadQuestions(quiz.id), attempt.answers);
  const { answers, ...rest } = attempt;
  res.json({ quiz: camelize(quiz), attempt: camelize(rest), results });
};

exports.history = async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.quiz_id, q.title, q.topic, q.difficulty, a.score, a.total, a.percentage::float,
            a.time_taken_seconds, a.completed_at
     FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
     WHERE a.user_id = $1 ORDER BY a.completed_at DESC LIMIT 100`,
    [req.user.id]
  );
  res.json({ attempts: camelizeRows(rows) });
};

exports.remove = async (req, res) => {
  const { rowCount } = await query('DELETE FROM quizzes WHERE id = $1 AND user_id = $2', [intParam(req), req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Quiz not found');
  res.status(204).end();
};
