const { query } = require('../config/db');
const { camelizeRows } = require('../utils/case');

exports.analytics = async (req, res) => {
  const uid = req.user.id;
  const { days } = req.valid.query;

  const [daily, subjectMinutes, subjectTasks, quizPerf, weekly, totals] = await Promise.all([
    query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS date, COALESCE(SUM(s.duration_minutes), 0)::int AS minutes
       FROM generate_series(current_date - ($2::int - 1) * interval '1 day', current_date::timestamp, interval '1 day') d
       LEFT JOIN study_sessions s ON s.user_id = $1 AND s.session_date = d::date
       GROUP BY d ORDER BY d`, [uid, days]),
    query(
      `SELECT subject, SUM(duration_minutes)::int AS minutes FROM study_sessions
       WHERE user_id = $1 AND session_date > current_date - $2::int GROUP BY subject`, [uid, days]),
    query(
      `SELECT subject, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
       FROM study_tasks WHERE user_id = $1 GROUP BY subject`, [uid]),
    query(
      `SELECT a.id, a.quiz_id, q.title, q.topic, a.score, a.total, a.percentage::float AS percentage, a.completed_at
       FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
       WHERE a.user_id = $1 AND a.completed_at >= now() - $2::int * interval '1 day'
       ORDER BY a.completed_at`, [uid, days]),
    query(
      `SELECT to_char(w, 'YYYY-MM-DD') AS week_start,
         (SELECT COALESCE(SUM(duration_minutes), 0) FROM study_sessions
            WHERE user_id = $1 AND session_date >= w::date AND session_date < (w + interval '7 days')::date)::int AS minutes,
         (SELECT COUNT(*) FROM quiz_attempts
            WHERE user_id = $1 AND completed_at >= w AND completed_at < w + interval '7 days')::int AS quizzes,
         (SELECT COUNT(*) FROM study_notes
            WHERE user_id = $1 AND created_at >= w AND created_at < w + interval '7 days')::int AS notes,
         (SELECT COUNT(*) FROM study_tasks
            WHERE user_id = $1 AND completed_at >= w AND completed_at < w + interval '7 days')::int AS tasks_completed
       FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') w
       ORDER BY w`, [uid]),
    query(
      `SELECT
         (SELECT COALESCE(SUM(duration_minutes), 0) FROM study_sessions WHERE user_id = $1 AND session_date > current_date - $2::int)::int AS minutes,
         (SELECT COUNT(DISTINCT session_date) FROM study_sessions WHERE user_id = $1 AND session_date > current_date - $2::int)::int AS active_days,
         (SELECT COALESCE(ROUND(AVG(percentage), 1), 0) FROM quiz_attempts WHERE user_id = $1 AND completed_at >= now() - $2::int * interval '1 day')::float AS avg_quiz`,
      [uid, days]),
  ]);

  // Merge study minutes and task completion per subject.
  const subjects = new Map();
  for (const r of subjectMinutes.rows) subjects.set(r.subject, { subject: r.subject, minutes: r.minutes, tasksTotal: 0, tasksCompleted: 0 });
  for (const r of subjectTasks.rows) {
    const entry = subjects.get(r.subject) || { subject: r.subject, minutes: 0, tasksTotal: 0, tasksCompleted: 0 };
    entry.tasksTotal = r.total;
    entry.tasksCompleted = r.completed;
    subjects.set(r.subject, entry);
  }
  const subjectProgress = [...subjects.values()]
    .map((s) => ({ ...s, completionRate: s.tasksTotal ? Math.round((s.tasksCompleted / s.tasksTotal) * 100) : null }))
    .sort((a, b) => b.minutes - a.minutes);

  const t = totals.rows[0];
  res.json({
    days,
    totals: { studyHours: Math.round((t.minutes / 60) * 10) / 10, activeDays: t.active_days, averageQuizScore: t.avg_quiz, quizzesTaken: quizPerf.rowCount },
    dailyStudy: daily.rows,
    subjectProgress,
    quizPerformance: camelizeRows(quizPerf.rows),
    weeklyActivity: camelizeRows(weekly.rows),
  });
};
