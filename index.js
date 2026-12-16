const express = require('express');
const h = require('../utils/asyncHandler');
const s = require('../validators/schemas');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { authLimiter, aiLimiter } = require('../middleware/rateLimits');

const auth = require('../controllers/authController');
const users = require('../controllers/userController');
const dashboard = require('../controllers/dashboardController');
const progress = require('../controllers/progressController');
const sessions = require('../controllers/sessionsController');
const chat = require('../controllers/chatController');
const notes = require('../controllers/notesController');
const quizzes = require('../controllers/quizController');
const tasks = require('../controllers/tasksController');
const documents = require('../controllers/documentsController');

const router = express.Router();

// ---- Public ----
router.post('/auth/register', authLimiter, validate(s.register), h(auth.register));
router.post('/auth/login', authLimiter, validate(s.login), h(auth.login));

// ---- Everything below requires a valid JWT ----
router.use(requireAuth);

router.get('/auth/me', h(auth.me));
router.post('/auth/logout', h(auth.logout));

router.get('/users/me', h(auth.me));
router.patch('/users/me', validate(s.updateProfile), h(users.updateProfile));
router.patch('/users/me/settings', validate(s.settings), h(users.updateSettings));
router.post('/users/me/password', validate(s.changePassword), h(users.changePassword));

router.get('/dashboard', h(dashboard.summary));
router.get('/progress', validate(s.progressQuery, 'query'), h(progress.analytics));

router.get('/sessions', h(sessions.list));
router.post('/sessions', validate(s.session), h(sessions.create));
router.delete('/sessions/:id', h(sessions.remove));

router.get('/chat/conversations', h(chat.listConversations));
router.get('/chat/conversations/:conversationId', h(chat.getConversation));
router.delete('/chat/conversations/:conversationId', h(chat.deleteConversation));
router.post('/chat/messages', aiLimiter, validate(s.chatMessage), h(chat.sendMessage));

router.get('/notes', validate(s.listQuery, 'query'), h(notes.list));
router.post('/notes', validate(s.noteCreate), h(notes.create));
router.post('/notes/generate', aiLimiter, validate(s.notesGenerate), h(notes.generate));
router.get('/notes/:id', h(notes.get));
router.patch('/notes/:id', validate(s.noteUpdate), h(notes.update));
router.delete('/notes/:id', h(notes.remove));

router.get('/quizzes', h(quizzes.list));
router.get('/quizzes/attempts', h(quizzes.history));
router.post('/quizzes/generate', aiLimiter, validate(s.quizGenerate), h(quizzes.generate));
router.get('/quizzes/:id', h(quizzes.get));
router.post('/quizzes/:id/attempts', validate(s.quizSubmit), h(quizzes.submit));
router.get('/quizzes/:id/attempts/:attemptId', h(quizzes.getAttempt));
router.delete('/quizzes/:id', h(quizzes.remove));

router.get('/tasks', validate(s.taskQuery, 'query'), h(tasks.list));
router.post('/tasks', validate(s.taskCreate), h(tasks.create));
router.patch('/tasks/:id', validate(s.taskUpdate), h(tasks.update));
router.delete('/tasks/:id', h(tasks.remove));

router.get('/documents', h(documents.list));
router.post('/documents', upload.single('file'), h(documents.upload));
router.get('/documents/:id', h(documents.get));
router.delete('/documents/:id', h(documents.remove));
router.post('/documents/:id/summary', aiLimiter, validate(s.docSummarize), h(documents.summarize));
router.post('/documents/:id/quiz', aiLimiter, validate(s.docQuiz), h(documents.generateQuiz));
router.get('/documents/:id/questions', h(documents.questions));
router.post('/documents/:id/questions', aiLimiter, validate(s.docAsk), h(documents.ask));

module.exports = router;
