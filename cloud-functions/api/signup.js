const { query } = require('../_shared/db');
const { hashPassword } = require('../_shared/auth');

exports.onRequestPost = async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const { username, password } = body;
    const email = body.email?.toLowerCase().trim();

    if (!username || !email || !password) {
      return new Response(JSON.stringify({ message: 'Missing required fields.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const userCheck = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (userCheck.rows.length > 0) {
      return new Response(JSON.stringify({ message: 'Email already in use.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const hashedPassword = await hashPassword(password);

    const insertQuery = `
      INSERT INTO users (username, email, password)
      VALUES ($1, $2, $3)
      RETURNING id, username, email, balance, uuid
    `;
    const newUser = await query(insertQuery, [username.trim(), email, hashedPassword]);

    return new Response(
      JSON.stringify({ message: 'User registered successfully!', user: newUser.rows[0] }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Signup Error:', error);
    return new Response(JSON.stringify({ message: 'Internal server error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
