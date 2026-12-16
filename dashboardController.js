const { query } = require('../config/db');
const { camelize, camelizeRows } = require('../utils/case');

const WEEKLY_SQL = `
  SELECT to_char(d, 'YYYY-MM-DD') AS date, COALESCE(SUM(s.duration_minutes), 0)::int AS minutes
  FROM generate_series(current_date - interval '6 days', current_date::timestamp, interval '1 day') d
  LEFT JOIN study_sessions s ON s.user_id = $1 AND s.session_date = d::date
  GROUP BY d ORDER BY d`;

const RECENT_SQL = `
  SELECT * FROM (
    SELECT 'note' AS type, id, title AS label, created_at AS occurred_at FROM study_notes WHERE user_id = $1
    UNION ALL
    SELECT 'quiz_attempt', q.id, q.title || ' — ' || a.score || '/' || a.total, a.completed_at
      FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id WHERE a.user_id = $1
    UNION ALL
    SELECT 'session', id, subject || ' · ' || duration_minutes || ' min', created_at FROM study_sessions WHERE user_id = $1
    UNION ALL
    SELECT 'task_completed', id, subject || COALESCE(': ' || topic, ''), completed_at
      FROM study_tasks WHERE user_id = $1 AND completed_at IS NOT NULL
    UNION ALL
    SELECT 'document', id, original_name, created_at FROM uploaded_documents WHERE user_id = $1
    UNION ALL
    SELECT 'chat', NULL, LEFT(content, 80), created_at FROM chat_history
      WHERE user_id = $1 AND role = 'user' AND document_id IS NULL
  ) t
  ORDER BY occurred_at DESC LIMIT 8`;

exports.summary = async (req, res) => {
  const uid = req.user.id;
  const [user, study, tasks, quiz, exams, today, weekly, recent] = await Promise.all([
    query('SELECT name FROM users WHERE id = $1', [uid]),
    query(
      `SELECT COALESCE(SUM(duration_minutes), 0)::int AS total_minutes,
              COALESCE(SUM(duration_minutes) FILTER (WHERE session_date >= current_date - 6), 0)::int AS week_minutes,
              COUNT(*)::int AS session_count
       FROM study_sessions WHERE user_id = $1`, [uid]),
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
              COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
              COUNT(*) FILTER (WHERE status = 'pending' AND due_date < now())::int AS overdue
       FROM study_tasks WHERE user_id = $1`, [uid]),
    query(
      `SELECT COUNT(*)::int AS attempts, COALESCE(ROUND(AVG(percentage), 1), 0)::float AS avg_percentage
       FROM quiz_attempts WHERE user_id = $1`, [uid]),
    query(
      `SELECT id, subject, topic, due_date FROM study_tasks
       WHERE user_id = $1 AND task_type = 'exam' AND status = 'pending' AND due_date >= now()
       ORDER BY due_date LIMIT 5`, [uid]),
    query(
      `SELECT id, subject, topic, task_type, priority, status, due_date FROM study_tasks
       WHERE user_id = $1 AND (task_date = current_date OR due_date::date = current_date)
       ORDER BY status DESC, priority = 'high' DESC, due_date NULLS LAST LIMIT 8`, [uid]),
    query(WEEKLY_SQL, [uid]),
    query(RECENT_SQL, [uid]),
  ]);

  const s = study.rows[0];
  res.json({
    userName: user.rows[0]?.name,
    stats: {
      totalStudyHours: Math.round((s.total_minutes / 60) * 10) / 10,
      weekStudyHours: Math.round((s.week_minutes / 60) * 10) / 10,
      sessionCount: s.session_count,
      tasksCompleted: tasks.rows[0].completed,
      tasksPending: tasks.rows[0].pending,
      tasksOverdue: tasks.rows[0].overdue,
      quizAttempts: quiz.rows[0].attempts,
      averageQuizScore: quiz.rows[0].avg_percentage,
    },
    upcomingExams: camelizeRows(exams.rows),
    todayTasks: camelizeRows(today.rows),
    weeklyStudy: weekly.rows,
    recentActivity: recent.rows.map(camelize),
  });
};
