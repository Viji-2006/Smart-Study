// Gemini REST client (generativelanguage.googleapis.com). Runs server-side only;
// the API key never reaches the browser.
const config = require('../config/env');
const HttpError = require('../utils/httpError');

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 90_000;

async function callGemini({ contents, system, json = false, temperature = 0.7, maxOutputTokens = 8192 }) {
  if (!config.geminiApiKey) {
    throw new HttpError(503, 'AI service is not configured. Add GEMINI_API_KEY to backend/.env and restart the server.');
  }

  const body = { contents, generationConfig: { temperature, maxOutputTokens } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE_URL}/${encodeURIComponent(config.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiApiKey },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new HttpError(504, 'The AI took too long to respond. Please try again.');
    throw new HttpError(502, 'Could not reach the AI service. Check your internet connection.');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || res.statusText;
    console.error(`[gemini] ${res.status}: ${msg}`);
    if (res.status === 429) throw new HttpError(429, 'AI usage limit reached. Please wait a minute and try again.');
    if (res.status === 400 || res.status === 403) throw new HttpError(502, `AI request was rejected: ${msg}`);
    throw new HttpError(502, 'The AI service returned an error. Please try again.');
  }

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) {
    const reason = data.promptFeedback?.blockReason || candidate?.finishReason || 'EMPTY';
    throw new HttpError(422, `The AI could not answer this request (${reason}). Try rephrasing it.`);
  }
  return text;
}

const userTurn = (text) => ({ role: 'user', parts: [{ text }] });

async function generateText(prompt, opts = {}) {
  return callGemini({ ...opts, contents: [userTurn(prompt)] });
}

async function generateJSON(prompt, opts = {}) {
  const raw = await callGemini({ ...opts, json: true, contents: [userTurn(prompt)] });
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    console.error('[gemini] invalid JSON:', cleaned.slice(0, 300));
    throw new HttpError(502, 'The AI returned an unexpected format. Please try again.');
  }
}

// history: [{ role: 'user' | 'model', content }]
async function chat(history, message, system, opts = {}) {
  const contents = history.map((m) => ({ role: m.role, parts: [{ text: m.content }] }));
  contents.push(userTurn(message));
  return callGemini({ ...opts, contents, system });
}

module.exports = { generateText, generateJSON, chat, isConfigured: () => Boolean(config.geminiApiKey) };
