const { query } = require('../../_shared/db');

exports.onRequestGet = async function onRequestGet(context) {
  try {
    const email = context.params.email?.toLowerCase().trim();

    const historyQuery = `
      SELECT * FROM transactions
      WHERE sender_email = $1 OR receiver_email = $1
      ORDER BY created_at DESC
      LIMIT 50
    `;
    const result = await query(historyQuery, [email]);

    return new Response(JSON.stringify(result.rows), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('History Error:', error);
    return new Response(JSON.stringify({ message: 'Internal server error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
