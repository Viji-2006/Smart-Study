const MAX_SOURCE_CHARS = 60000;
const clip = (t) => (t.length > MAX_SOURCE_CHARS ? `${t.slice(0, MAX_SOURCE_CHARS)}\n\n[...content truncated]` : t);

const TUTOR_SYSTEM = `You are Smart Study AI, a patient, encouraging tutor for college students.
- Explain concepts in simple language first, then add depth.
- Use step-by-step reasoning for problems, derivations and algorithms.
- Give concrete, relatable examples; for programming topics, include short code examples.
- Format answers in Markdown (headings, bullet lists, tables, fenced code blocks) when it helps readability.
- If a question is ambiguous, state the assumption you are making.
- If you are not sure about a fact, say so instead of inventing it.
- Stay focused on learning; politely redirect requests unrelated to studying.`;

function sourceBlock(topic, content) {
  if (content) {
    return `Use ONLY the following study material as your source.${topic ? ` Focus on: "${topic}".` : ''}

MATERIAL:
"""
${clip(content)}
"""`;
  }
  return `Topic: "${topic}" (college level).`;
}

const notesPrompt = ({ topic, content }) => `Create clear, well-structured study notes.
${sourceBlock(topic, content)}

Return ONLY a JSON object with exactly this shape:
{
  "title": string,
  "summary": string (3-5 sentences),
  "keyPoints": string[] (5-8 short, exam-focused points),
  "sections": [ { "heading": string, "points": string[] } ] (3-7 sections; points are concise bullet sentences, include definitions, formulas and examples where relevant)
}`;

const quizPrompt = ({ topic, content, count, difficulty }) => `Write a ${difficulty} multiple-choice quiz with exactly ${count} questions.
${sourceBlock(topic, content)}

Rules:
- Each question has exactly 4 distinct options and exactly one correct answer.
- Vary the position of the correct answer.
- Avoid "all of the above" / "none of the above".
- The explanation (1-3 sentences) says why the correct answer is right.

Return ONLY a JSON object with exactly this shape:
{
  "title": string,
  "questions": [ { "question": string, "options": [string, string, string, string], "correctIndex": integer 0-3, "explanation": string } ]
}`;

const summaryPrompt = (text) => `Summarise the following study document for a student revising for exams.

DOCUMENT:
"""
${clip(text)}
"""

Return ONLY a JSON object: { "summary": string (2-3 short paragraphs), "keyPoints": string[] (6-10 points) }`;

const documentQaSystem = (name, text) => `You are Smart Study AI. Answer the student's questions using ONLY the document below ("${name}").
- Quote or paraphrase the relevant part of the document in your answer.
- If the answer is not in the document, say clearly that the document does not cover it, then (optionally) give a brief general answer labelled "General knowledge".
- Use Markdown for readability.

DOCUMENT:
"""
${clip(text)}
"""`;

module.exports = { TUTOR_SYSTEM, notesPrompt, quizPrompt, summaryPrompt, documentQaSystem };
