const { query } = require('../_shared/db');
const { comparePassword, generateToken } = require('../_shared/auth');

exports.onRequestPost = async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const password = body.password;
    const email = body.email?.toLowerCase().trim();

    if (!email || !password) {
      return new Response(JSON.stringify({ message: 'Missing required fields.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const userResult = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (userResult.rows.length === 0) {
      return new Response(JSON.stringify({ message: 'Invalid credentials.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const user = userResult.rows[0];
    const isMatch = await comparePassword(password, user.password);

    if (!isMatch) {
      return new Response(JSON.stringify({ message: 'Invalid credentials.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const token = generateToken({ id: user.id, username: user.username });

    return new Response(
      JSON.stringify({
        message: 'Login successful!',
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          balance: user.balance,
          uuid: user.uuid,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Login Error:', error);
    return new Response(JSON.stringify({ message: 'Internal server error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
