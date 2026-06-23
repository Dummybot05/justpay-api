const { pool, query } = require('../_shared/db');

exports.onRequestPost = async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const amount = parseFloat(body.amount);
    const senderEmail = body.senderEmail?.toLowerCase().trim();
    const receiverUuid = body.receiverUuid?.trim();

    if (!senderEmail || !receiverUuid || isNaN(amount) || amount <= 0) {
      return new Response(JSON.stringify({ message: 'Invalid transfer details.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(receiverUuid)) {
      return new Response(JSON.stringify({ message: 'Invalid QR Code format.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const senderRes = await client.query('SELECT balance FROM users WHERE email = $1', [senderEmail]);
      if (senderRes.rows.length === 0) throw new Error('Sender not found');

      if (parseFloat(senderRes.rows[0].balance) < amount) {
        await client.query('ROLLBACK');
        return new Response(JSON.stringify({ message: 'Insufficient funds.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const receiverRes = await client.query('SELECT email FROM users WHERE uuid = $1', [receiverUuid]);
      if (receiverRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return new Response(JSON.stringify({ message: 'Receiver not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const receiverEmail = receiverRes.rows[0].email;

      if (senderEmail === receiverEmail) {
        await client.query('ROLLBACK');
        return new Response(JSON.stringify({ message: 'Cannot send money to yourself.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      await client.query('UPDATE users SET balance = balance - $1 WHERE email = $2', [amount, senderEmail]);
      await client.query('UPDATE users SET balance = balance + $1 WHERE email = $2', [amount, receiverEmail]);
      await client.query(
        'INSERT INTO transactions (sender_email, receiver_email, amount) VALUES ($1, $2, $3)',
        [senderEmail, receiverEmail, amount]
      );

      await client.query('COMMIT');
      return new Response(JSON.stringify({ message: 'Transfer successful!' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      console.error('Transfer Error:', error);
      return new Response(JSON.stringify({ message: 'Internal server error.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Transfer Connection Error:', error);
    return new Response(JSON.stringify({ message: 'Internal server error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
