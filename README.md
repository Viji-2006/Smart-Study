# Smart Study AI
**Learn Smarter. Study Better. Achieve More.**

An AI-powered study platform for college students: an AI tutor chat, notes and quiz generators, a study planner, document learning (upload → summary, quiz, Q&A) and progress analytics.

| Layer | Tech |
|---|---|
| Frontend *(Stage 2)* | React + Vite, Tailwind CSS, Lucide React, Framer Motion |
| Backend | Node.js, Express, REST, JWT auth, Zod validation |
| Database | PostgreSQL 13+ |
| AI | Google Gemini (server-side only) |

## Build status
- **Stage 1 — Database + backend API: done** (this package)
- **Stage 2 — React frontend: next**, wired to the endpoints below

---

## 1. Prerequisites
- Node.js **18.18+** (uses built-in `fetch`)
- PostgreSQL **13+** (uses `gen_random_uuid()` and generated columns)
- A Gemini API key from Google AI Studio

## 2. Setup
```bash
# 1. Create the database
createdb smart_study_ai          # or in psql: CREATE DATABASE smart_study_ai;

# 2. Configure environment
cp .env.example backend/.env     # then edit DATABASE_URL, JWT_SECRET, GEMINI_API_KEY

# 3. Install and initialise
cd backend
npm install
npm run db:init                  # applies database/schema.sql (safe to re-run)
npm run db:seed                  # optional: creates the sample test account

# 4. Run
npm run dev                      # http://localhost:5000/api
```
Check it is healthy: `GET http://localhost:5000/api/health` → `{ "database": "up", "aiConfigured": true }`.

## 3. Sample test account
After `npm run db:seed`:

| Email | Password |
|---|---|
| `demo@smartstudy.ai` | `Demo@1234` |

The seed adds 3 weeks of study sessions and a few planner tasks/exams so the dashboard and charts have data. Notes, quizzes and chats are **not** seeded — they are created for real through Gemini.

---

## 4. API reference
All routes are prefixed with `/api`. Except register/login, every route needs `Authorization: Bearer <token>`.
Errors always look like `{ "error": "message", "details": [{ "field", "message" }] }`.

| Feature | Method & path | Notes |
|---|---|---|
| **Auth** | `POST /auth/register` | `{ name, email, password, college?, course? }` → `{ token, user }` |
| | `POST /auth/login` | `{ email, password }` → `{ token, user }` |
| | `GET /auth/me` · `POST /auth/logout` | logout revokes all existing tokens |
| **Profile & settings** | `PATCH /users/me` | `{ name, college, course, yearOfStudy, bio }` |
| | `PATCH /users/me/settings` | `{ theme: light/dark/system, notifyEmail, notifyReminders }` |
| | `POST /users/me/password` | `{ currentPassword, newPassword }` → new token |
| **Dashboard** | `GET /dashboard` | stats, upcoming exams, today's tasks, 7-day chart, recent activity |
| **Progress** | `GET /progress?days=7\|30\|90` | daily study, subject progress, quiz performance, 8-week activity |
| **Study sessions** | `GET/POST /sessions` · `DELETE /sessions/:id` | `{ subject, topic?, durationMinutes, sessionDate? }` |
| **AI assistant** | `POST /chat/messages` | `{ message, conversationId? }` — omit id to start a new thread |
| | `GET /chat/conversations` · `GET/DELETE /chat/conversations/:id` | history |
| **Notes** | `POST /notes/generate` | `{ topic?, content?, title? }` — AI notes with summary + key points |
| | `GET /notes?q=` · `POST /notes` · `GET/PATCH/DELETE /notes/:id` | save & edit |
| **Quizzes** | `POST /quizzes/generate` | `{ topic?, content?, questionCount 3–20, difficulty }` → `{ quizId }` |
| | `GET /quizzes/:id` | questions **without** answers |
| | `POST /quizzes/:id/attempts` | `{ answers: [{ questionId, selectedIndex }], timeTakenSeconds? }` → score, correct answers, explanations |
| | `GET /quizzes` · `GET /quizzes/attempts` · `GET /quizzes/:id/attempts/:attemptId` · `DELETE /quizzes/:id` | history & review |
| **Planner** | `GET /tasks?status=&type=&from=&to=` | tasks + completion % |
| | `POST /tasks` · `PATCH/DELETE /tasks/:id` | `taskType`: study/revision/assignment/exam; `status`: pending/completed |
| **Documents** | `POST /documents` | multipart field `file` — PDF, DOCX, TXT, MD (≤10 MB) |
| | `GET /documents` · `GET/DELETE /documents/:id` | |
| | `POST /documents/:id/summary` | `{ force? }` — cached after first run |
| | `POST /documents/:id/quiz` | `{ questionCount, difficulty }` → `{ quizId }` |
| | `GET/POST /documents/:id/questions` | Q&A answered from the document only |

### Quick test with curl
```bash
TOKEN=$(curl -s -X POST localhost:5000/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"demo@smartstudy.ai","password":"Demo@1234"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")

curl -s localhost:5000/api/dashboard -H "Authorization: Bearer $TOKEN"
curl -s -X POST localhost:5000/api/notes/generate -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"topic":"TCP three-way handshake"}'
curl -s -X POST localhost:5000/api/documents -H "Authorization: Bearer $TOKEN" -F "file=@./unit1.pdf"
```

---

## 5. Database
Schema: `database/schema.sql` — tables `users`, `study_sessions`, `study_notes`, `quizzes`, `quiz_questions`, `quiz_attempts`, `study_tasks`, `chat_history`, `uploaded_documents`, with primary/foreign keys (`ON DELETE CASCADE` from users), CHECK constraints, indexes, and `updated_at` triggers.

Design notes:
- `quiz_attempts.percentage` is a generated column, so scores can't drift out of sync.
- `study_tasks` stores exams too (`task_type = 'exam'`), which powers "Upcoming exams" on the dashboard.
- `chat_history.document_id` separates document Q&A threads from general tutor chats.
- Uploaded files are not stored; only their extracted text is kept.

## 6. Security
- Passwords hashed with bcrypt (12 rounds); JWT auth with `token_version` revocation (logout / password change).
- Gemini key lives only in `backend/.env`; the browser never calls Gemini directly.
- All inputs validated with Zod; all SQL is parameterised; every query is scoped to the logged-in user.
- Helmet headers, CORS allow-list, rate limits on login and AI routes, file type/size limits on uploads.

## 7. Project structure
```
smart-study-ai/
├── backend/
│   ├── scripts/            db-init.js, seed.js
│   └── src/
│       ├── config/         env.js, db.js
│       ├── controllers/    auth, user, dashboard, progress, sessions, chat, notes, quiz, tasks, documents
│       ├── middleware/     auth, validate, upload, rateLimits, errorHandler
│       ├── routes/         index.js
│       ├── services/       gemini.js, prompts.js, quizService.js, documentText.js
│       ├── utils/          httpError, asyncHandler, params, case, sql
│       ├── validators/     schemas.js
│       ├── app.js
│       └── server.js
├── database/schema.sql
├── frontend/               (Stage 2)
├── .env.example
└── README.md
```

## 8. Troubleshooting
| Symptom | Fix |
|---|---|
| `Missing required environment variables` | Create `backend/.env` from `.env.example` |
| `503 Database is unavailable` | Start PostgreSQL; check `DATABASE_URL`; run `npm run db:init` |
| `503 AI service is not configured` | Set `GEMINI_API_KEY` and restart |
| `429 AI usage limit reached` | Free-tier Gemini quota hit — wait a minute |
| Upload says "very little text" | The PDF is scanned images; OCR isn't supported yet |
