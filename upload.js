const path = require('path');
const multer = require('multer');
const config = require('../config/env');
const HttpError = require('../utils/httpError');

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'];

const upload = multer({
  storage: multer.memoryStorage(), // text is extracted then stored in PostgreSQL; the binary is not kept
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new HttpError(400, `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`));
    }
    cb(null, true);
  },
});

module.exports = { upload, ALLOWED_EXTENSIONS };
