const config = require('./config/env');
const app = require('./app');
const { pool } = require('./config/db');

pool.query('SELECT 1')
  .then(() => console.log('✓ Connected to PostgreSQL'))
  .catch((err) => console.error('✗ PostgreSQL connection failed:', err.message));

const server = app.listen(config.port, () => {
  console.log(`✓ Smart Study AI API running at http://localhost:${config.port}/api`);
});

const shutdown = () => server.close(() => pool.end().finally(() => process.exit(0)));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
