const { z } = require('zod');

const str = (min, max) => z.string().trim().min(min).max(max);
// Optional text: '' → null (clears the field), undefined → left unchanged.
const optStr = (max) => z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(max).nullable().optional());
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
const dateTimeStr = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date/time');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
const difficulty = z.enum(['easy', 'medium', 'hard']);
const taskType = z.enum(['study', 'revision', 'assignment', 'exam']);
const priority = z.enum(['low', 'medium', 'high']);

const needsSource = (d) => Boolean(d.topic) || (d.content && d.content.length >= 50);
const sourceMsg = { message: 'Enter a topic or paste at least 50 characters of study content', path: ['topic'] };

const taskFields = {
  subject: str(1, 100),
  topic: optStr(150),
  description: optStr(1000),
  taskType,
  taskDate: dateStr.nullable().optional(),
  dueDate: dateTimeStr.nullable().optional(),
  priority,
};

module.exports = {
  register: z.object({ name: str(2, 80), email, password, college: optStr(150), course: optStr(100) }),
  login: z.object({ email, password: z.string().min(1, 'Password is required') }),

  updateProfile: z.object({
    name: str(2, 80).optional(),
    college: optStr(150),
    course: optStr(100),
    yearOfStudy: z.number().int().min(1).max(6).nullable().optional(),
    bio: optStr(500),
  }),
  changePassword: z
    .object({ currentPassword: z.string().min(1, 'Current password is required'), newPassword: password })
    .refine((d) => d.currentPassword !== d.newPassword, { message: 'New password must be different', path: ['newPassword'] }),
  settings: z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    notifyEmail: z.boolean().optional(),
    notifyReminders: z.boolean().optional(),
  }),

  session: z.object({
    subject: str(1, 100),
    topic: optStr(150),
    durationMinutes: z.coerce.number().int().min(1).max(1440),
    sessionDate: dateStr.optional(),
    notes: optStr(1000),
  }),

  chatMessage: z.object({ message: str(1, 4000), conversationId: z.string().uuid().optional() }),

  notesGenerate: z
    .object({ topic: optStr(200), content: optStr(30000), title: optStr(200) })
    .refine(needsSource, sourceMsg),
  noteCreate: z.object({
    title: str(1, 200),
    topic: optStr(200),
    content: z.string().max(100000).default(''),
    summary: optStr(5000),
    keyPoints: z.array(str(1, 500)).max(30).default([]),
  }),
  noteUpdate: z.object({
    title: str(1, 200).optional(),
    topic: optStr(200),
    content: z.string().max(100000).optional(),
    summary: optStr(5000),
    keyPoints: z.array(str(1, 500)).max(30).optional(),
  }),
  listQuery: z.object({ q: z.string().trim().max(100).optional() }),

  quizGenerate: z
    .object({
      topic: optStr(200),
      content: optStr(30000),
      questionCount: z.coerce.number().int().min(3).max(20).default(5),
      difficulty: difficulty.default('medium'),
    })
    .refine(needsSource, sourceMsg),
  quizSubmit: z.object({
    answers: z
      .array(z.object({ questionId: z.number().int().positive(), selectedIndex: z.number().int().min(0).max(3).nullable() }))
      .max(50),
    timeTakenSeconds: z.number().int().min(0).max(86400).optional(),
  }),

  taskCreate: z.object({ ...taskFields, taskType: taskType.default('study'), priority: priority.default('medium') }),
  taskUpdate: z.object({ ...taskFields, status: z.enum(['pending', 'completed']) }).partial(),
  taskQuery: z.object({
    status: z.enum(['pending', 'completed']).optional(),
    type: taskType.optional(),
    from: dateStr.optional(),
    to: dateStr.optional(),
  }),

  docSummarize: z.object({ force: z.boolean().optional() }),
  docQuiz: z.object({
    questionCount: z.coerce.number().int().min(3).max(20).default(5),
    difficulty: difficulty.default('medium'),
  }),
  docAsk: z.object({ question: str(1, 2000) }),

  progressQuery: z.object({
    days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d), 'days must be 7, 30 or 90').default(30),
  }),
};
