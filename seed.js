// Creates a sample test account with a little planner/study history so the
// dashboard and charts have something to show. AI-generated content (notes,
// quizzes, chat) is NOT seeded — create it through the app with your Gemini key.
const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../src/config/db');

const DEMO = { name: 'Demo Student', email: 'demo@smartstudy.ai', password: 'Demo@1234' };
const SUBJECTS = ['Data Structures', 'Operating Systems', 'DBMS', 'Computer Networks'];

(async () => {
  try {
    const created = await withTransaction(async (c) => {
      const { rows: existing } = await c.query('SELECT id FROM users WHERE email = $1', [DEMO.email]);
      if (existing.length) return false;

      const hash = await bcrypt.hash(DEMO.password, 12);
      const { rows: [u] } = await c.query(
        `INSERT INTO users (name, email, password_hash, college, course, year_of_study)
         VALUES ($1, $2, $3, 'Demo Institute of Technology', 'B.E. CSE', 3) RETURNING id`,
        [DEMO.name, DEMO.email, hash]
      );

      for (let day = 0; day < 21; day += 1) {
        if (day % 4 === 3) continue; // a few rest days
        await c.query(
          `INSERT INTO study_sessions (user_id, subject, duration_minutes, session_date)
           VALUES ($1, $2, $3, current_date - $4::int)`,
          [u.id, SUBJECTS[day % SUBJECTS.length], 30 + ((day * 23) % 90), day]
        );
      }

      const tasks = [
        ['Data Structures', 'AVL tree rotations', 'study', 0, null, 'high', true],
        ['DBMS', 'Normalization up to BCNF', 'revision', 0, null, 'medium', false],
        ['Operating Systems', 'Deadlock problems', 'assignment', 2, '3 days', 'medium', false],
        ['Computer Networks', 'Unit 1–3', 'exam', null, '7 days', 'high', false],
        ['DBMS', 'Internal assessment 2', 'exam', null, '12 days', 'high', false],
        ['Data Structures', 'Graph traversal (BFS/DFS)', 'study', -1, null, 'low', true],
      ];
      for (const [subject, topic, type, dayOffset, dueIn, priority, done] of tasks) {
        await c.query(
          `INSERT INTO study_tasks (user_id, subject, topic, task_type, task_date, due_date, priority, status, completed_at)
           VALUES ($1, $2, $3, $4,
                   CASE WHEN $5::int IS NULL THEN NULL ELSE current_date + $5::int END,
                   CASE WHEN $6::text IS NULL THEN NULL ELSE date_trunc('day', now()) + interval '10 hours' + $6::interval END,
                   $7, $8, CASE WHEN $9 THEN now() ELSE NULL END)`,
          [u.id, subject, topic, type, dayOffset, dueIn, priority, done ? 'completed' : 'pending', done]
        );
      }
      return true;
    });
    console.log(created ? '✓ Demo account created' : '• Demo account already exists — nothing changed');
    console.log(`  Email: ${DEMO.email}\n  Password: ${DEMO.password}`);
  } catch (err) {
    console.error('✗ Seeding failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
