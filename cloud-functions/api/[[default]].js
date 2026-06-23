require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();

// --- 1. SECURITY & MIDDLEWARE ---
app.use(helmet()); // Secures HTTP headers
app.use(cors());
app.use(express.json());

// Global Rate Limiter: Prevents spam/brute-force attacks
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per window
    message: { message: 'Too many requests from this IP, please try again later.' }
});
app.use('/api/', apiLimiter);

// --- 2. DATABASE CONFIGURATION ---
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true },
});

pool.on('error', (err) => console.error('Idle database error:', err.message));

pool.connect((err) => {
    if (err) console.error('Database connection error:', err.stack);
    else console.log('Connected to Neon PostgreSQL!');
});

// --- 3. ENDPOINTS ---

// SIGNUP
app.post('/api/signup', async (req, res) => {
    try {
        const { username, password } = req.body;
        const email = req.body.email?.toLowerCase().trim(); // Sanitize input

        if (!username || !email || !password) {
            return res.status(400).json({ message: 'Missing required fields.' });
        }

        const userCheck = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
        if (userCheck.rows.length > 0) {
            return res.status(400).json({ message: 'Email already in use.' });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const insertQuery = `
            INSERT INTO users (username, email, password) 
            VALUES ($1, $2, $3) 
            RETURNING id, username, email, balance, uuid
        `;
        const newUser = await pool.query(insertQuery, [username.trim(), email, hashedPassword]);

        res.status(201).json({ 
            message: 'User registered successfully!',
            user: newUser.rows[0] 
        });
    } catch (error) {
        console.error('Signup Error:', error);
        res.status(500).json({ message: 'Internal server error.' });
    }
});

// LOGIN
app.post('/api/login', async (req, res) => {
    try {
        const password = req.body.password;
        const email = req.body.email?.toLowerCase().trim(); 

        if (!email || !password) {
            return res.status(400).json({ message: 'Missing required fields.' });
        }

        const userResult = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        if (userResult.rows.length === 0) {
            return res.status(400).json({ message: 'Invalid credentials.' });
        }

        const user = userResult.rows[0];
        const isMatch = await bcrypt.compare(password, user.password);
        
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials.' });
        }

        const token = jwt.sign(
            { id: user.id, username: user.username }, 
            process.env.JWT_SECRET, 
            { expiresIn: '7d' } // Extended to 7 days for mobile app convenience
        );

        res.status(200).json({ 
            message: 'Login successful!',
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                balance: user.balance,
                uuid: user.uuid
            }
        });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ message: 'Internal server error.' });
    }
});

// TRANSFER MONEY
app.post('/api/transfer', async (req, res) => {
    const amount = parseFloat(req.body.amount);
    const senderEmail = req.body.senderEmail?.toLowerCase().trim();
    const receiverUuid = req.body.receiverUuid?.trim();

    if (!senderEmail || !receiverUuid || isNaN(amount) || amount <= 0) {
        return res.status(400).json({ message: 'Invalid transfer details.' });
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(receiverUuid)) {
        return res.status(400).json({ message: 'Invalid QR Code format.' });
    }

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Check Sender
        const senderRes = await client.query('SELECT balance FROM users WHERE email = $1', [senderEmail]);
        if (senderRes.rows.length === 0) throw new Error('Sender not found');
        
        if (parseFloat(senderRes.rows[0].balance) < amount) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Insufficient funds.' });
        }

        // Check Receiver
        const receiverRes = await client.query('SELECT email FROM users WHERE uuid = $1', [receiverUuid]);
        if (receiverRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Receiver not found.' });
        }
        
        const receiverEmail = receiverRes.rows[0].email;

        if (senderEmail === receiverEmail) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Cannot send money to yourself.' });
        }

        // Execute Transfer
        await client.query('UPDATE users SET balance = balance - $1 WHERE email = $2', [amount, senderEmail]);
        await client.query('UPDATE users SET balance = balance + $1 WHERE email = $2', [amount, receiverEmail]);
        await client.query('INSERT INTO transactions (sender_email, receiver_email, amount) VALUES ($1, $2, $3)', [senderEmail, receiverEmail, amount]);

        await client.query('COMMIT'); 
        res.status(200).json({ message: 'Transfer successful!' });

    } catch (error) {
        await client.query('ROLLBACK'); 
        console.error('Transfer Error:', error);
        res.status(500).json({ message: 'Internal server error.' });
    } finally {
        client.release(); 
    }
});

// GET HISTORY
app.get('/api/history/:email', async (req, res) => {
    try {
        const email = req.params.email?.toLowerCase().trim();

        const historyQuery = `
            SELECT * FROM transactions 
            WHERE sender_email = $1 OR receiver_email = $1 
            ORDER BY created_at DESC 
            LIMIT 50
        `;
        const result = await pool.query(historyQuery, [email]);

        res.status(200).json(result.rows);
    } catch (error) {
        console.error('History Error:', error);
        res.status(500).json({ message: 'Internal server error.' });
    }
});

//const PORT = process.env.PORT || 3000;
//app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

module.exports = app;