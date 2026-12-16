const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/env');
const { query } = require('./config/db');
const gemini = require('./services/gemini');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(helmet());
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || config.clientOrigins.includes(origin)),
}));
app.use(express.json({ limit: '1mb' }));
if (config.nodeEnv !== 'test') app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));

app.get('/api/health', async (req, res) => {
  let database = 'up';
  try { await query('SELECT 1'); } catch { database = 'down'; }
  res.status(database === 'up' ? 200 : 503).json({ status: 'ok', database, aiConfigured: gemini.isConfigured(), model: config.geminiModel });
});

app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
