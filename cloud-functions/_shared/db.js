const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

pool.on('error', (err) => console.error('Idle database error:', err.message));

async function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query };
