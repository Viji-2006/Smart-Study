const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const HttpError = require('../utils/httpError');

async function extractText(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  let text;
  try {
    if (ext === '.pdf') text = (await pdfParse(file.buffer)).text;
    else if (ext === '.docx') text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
    else text = file.buffer.toString('utf8');
  } catch {
    throw new HttpError(422, 'Could not read this file. It may be corrupted or password-protected.');
  }

  text = (text || '')
    .replace(/\r/g, '')
    .replace(/\u0000/g, '') // PostgreSQL rejects NUL bytes in TEXT
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (text.length < 50) {
    throw new HttpError(422, 'Very little text could be extracted. Scanned (image-only) PDFs are not supported yet.');
  }
  return text;
}

module.exports = { extractText };
