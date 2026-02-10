require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');

const PORT = process.env.PORT || 4242;

// Initialize Postgres connection pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://localhost/voicerecorder'
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

// Initialize database tables
async function initializeDatabase() {
  try {
    // Users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        email TEXT,
        is_admin BOOLEAN DEFAULT false,
        is_paid BOOLEAN DEFAULT false,
        is_verified BOOLEAN DEFAULT false,
        stripe_customer_id TEXT,
        subscription_id TEXT,
        subscription_status TEXT,
        subscription_current_period_end INTEGER,
        otp_code_hash TEXT,
        otp_expires BIGINT,
        otp_attempts INTEGER DEFAULT 0,
        otp_requested_at BIGINT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Recordings table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS recordings (
        id SERIAL PRIMARY KEY,
        owner TEXT NOT NULL,
        title TEXT,
        date TEXT,
        duration TEXT,
        filename TEXT NOT NULL,
        notes TEXT,
        created_at BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
      )
    `);

    console.log('Database tables initialized');
  } catch (err) {
    console.error('Failed to initialize database', err);
  }
}

initializeDatabase();

const app = express();
app.use(cors());
app.use(express.json());

// Serve static files (HTML, CSS, JS)
app.use(express.static(__dirname));

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ ok: true, db: 'connected' });
  } catch (err) {
    return res.status(503).json({ ok: false, db: 'disconnected' });
  }
});

const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';

function generateToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

function authenticateToken(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth) return res.status(401).json({ error: 'Missing Authorization header' });
  const parts = auth.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return res.status(401).json({ error: 'Invalid Authorization format' });
  const token = parts[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// multer setup for uploads
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, uploadsDir); },
  filename: function (req, file, cb) { cb(null, `${Date.now()}_${file.originalname}`); }
});
const upload = multer({ storage });

// Helper: Generate 6-digit OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Helper: Send OTP email
async function sendOTPEmail(email, otp) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('SMTP not configured, missing SMTP_HOST/SMTP_USER/SMTP_PASS');
    return { ok: false, error: 'SMTP not configured' };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  const mail = {
    from: process.env.FROM_EMAIL || process.env.SMTP_USER,
    to: email,
    subject: 'Your verification code',
    text: `Your 6-digit verification code is: ${otp}\n\nThis code expires in 15 minutes. Do not share this code.`,
    html: `<h2>Email Verification</h2><p>Your 6-digit code is: <strong style="font-size:24px;letter-spacing:2px;">${otp}</strong></p><p>This code expires in 15 minutes.</p>`
  };

  try {
    await transporter.verify();
  } catch (err) {
    console.error('SMTP verification failed', err);
    return { ok: false, error: err.message || 'SMTP verification failed' };
  }

  try {
    await transporter.sendMail(mail);
    return { ok: true };
  } catch (err) {
    console.error('Failed to send OTP email', err);
    return { ok: false, error: err.message || 'SMTP send failed' };
  }
}

// POST /email-test - send a test OTP email
app.post('/email-test', async (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Missing email' });

  const otp = generateOTP();
  const sendResult = await sendOTPEmail(email, otp);

  if (!sendResult.ok) {
    return res.status(502).json({
      error: 'Email delivery failed',
      detail: process.env.NODE_ENV === 'development' ? sendResult.error : undefined
    });
  }

  return res.json({ ok: true, message: 'Test email sent' });
});

// Registration endpoint - generates 6-digit OTP
app.post('/register', async (req, res) => {
  const { username, password, email } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ error: 'Missing username or password' });
  }

  // Email is optional but recommended
  const userEmail = email || username;

  try {
    // Check if user exists
    const userCheck = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
    if (userCheck.rows.length > 0) {
      return res.status(409).json({ error: 'User already exists' });
    }

    // Hash password
    const passwordHash = await new Promise((resolve, reject) => {
      bcrypt.hash(password, 10, (err, hash) => (err ? reject(err) : resolve(hash)));
    });

    // Generate 6-digit OTP
    const otp = generateOTP();

    // Hash OTP for storage
    const otpHash = await new Promise((resolve, reject) => {
      bcrypt.hash(otp, 10, (err, hash) => (err ? reject(err) : resolve(hash)));
    });

    // Set expiry: 15 minutes from now
    const otpExpires = Math.floor(Date.now() / 1000) + 15 * 60;
    const otpRequestedAt = Math.floor(Date.now() / 1000);

    // Insert user with OTP
    await pool.query(
      `INSERT INTO users (username, password_hash, email, is_verified, otp_code_hash, otp_expires, otp_requested_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [username, passwordHash, userEmail, false, otpHash, otpExpires, otpRequestedAt]
    );

    // Send OTP email
    const sendResult = await sendOTPEmail(userEmail, otp);
    if (!sendResult.ok) {
      await pool.query('DELETE FROM users WHERE username = $1', [username]);
      return res.status(502).json({
        error: 'Email delivery failed',
        detail: process.env.NODE_ENV === 'development' ? sendResult.error : undefined
      });
    }

    return res.json({
      ok: true,
      message: `OTP sent to ${userEmail}. Check your inbox.`,
      debug: process.env.NODE_ENV === 'development' ? `OTP: ${otp}` : undefined
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /verify-otp - Verify 6-digit code
app.post('/verify-otp', async (req, res) => {
  const { username, otp_code } = req.body || {};

  if (!username || !otp_code) {
    return res.status(400).json({ error: 'Missing username or OTP code' });
  }

  try {
    // Fetch user
    const result = await pool.query(
      'SELECT id, otp_code_hash, otp_expires, otp_attempts FROM users WHERE username = $1',
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    const now = Math.floor(Date.now() / 1000);

    // Check if OTP was ever generated
    if (!user.otp_code_hash) {
      return res.status(400).json({ error: 'No OTP generated. Please sign up again.' });
    }

    // Check if OTP expired
    if (user.otp_expires < now) {
      // Clear expired OTP
      await pool.query('UPDATE users SET otp_code_hash = NULL, otp_expires = NULL, otp_attempts = 0 WHERE id = $1', [user.id]);
      return res.status(400).json({ error: 'OTP expired. Please request a new one.' });
    }

    // Check attempts (block after 5 failed attempts)
    if ((user.otp_attempts || 0) >= 5) {
      return res.status(429).json({ error: 'Too many failed attempts. Please request a new OTP.' });
    }

    // Compare OTP (bcrypt.compare hashed OTP)
    const isValidOTP = await new Promise((resolve, reject) => {
      bcrypt.compare(otp_code, user.otp_code_hash, (err, same) => (err ? reject(err) : resolve(same)));
    });

    if (!isValidOTP) {
      // Increment failed attempts
      const newAttempts = (user.otp_attempts || 0) + 1;
      await pool.query('UPDATE users SET otp_attempts = $1 WHERE id = $2', [newAttempts, user.id]);

      return res.status(401).json({
        error: 'Invalid OTP code',
        attempts_remaining: 5 - newAttempts
      });
    }

    // ✅ OTP is valid! Mark user as verified and clear OTP
    await pool.query(
      `UPDATE users SET is_verified = true, otp_code_hash = NULL, otp_expires = NULL, otp_attempts = 0
       WHERE id = $1`,
      [user.id]
    );

    return res.json({
      ok: true,
      message: 'Email verified! You can now log in.'
    });
  } catch (err) {
    console.error('OTP verification error:', err);
    return res.status(500).json({ error: 'Verification failed' });
  }
});

// POST /resend-otp - Resend OTP (rate limited to 1 per 60 seconds)
app.post('/resend-otp', async (req, res) => {
  const { username } = req.body || {};

  if (!username) {
    return res.status(400).json({ error: 'Missing username' });
  }

  try {
    const result = await pool.query(
      'SELECT id, email, otp_requested_at FROM users WHERE username = $1',
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    const now = Math.floor(Date.now() / 1000);

    // Rate limit: only 1 resend per 60 seconds
    if (user.otp_requested_at && now - user.otp_requested_at < 60) {
      return res.status(429).json({
        error: 'Please wait before requesting another OTP',
        retry_after: 60 - (now - user.otp_requested_at)
      });
    }

    // Generate new OTP
    const otp = generateOTP();
    const otpHash = await new Promise((resolve, reject) => {
      bcrypt.hash(otp, 10, (err, hash) => (err ? reject(err) : resolve(hash)));
    });

    const otpExpires = now + 15 * 60;

    // Update OTP and reset attempts
    await pool.query(
      'UPDATE users SET otp_code_hash = $1, otp_expires = $2, otp_attempts = 0, otp_requested_at = $3 WHERE id = $4',
      [otpHash, otpExpires, now, user.id]
    );

    // Send new OTP
    const sendResult = await sendOTPEmail(user.email || username, otp);
    if (!sendResult.ok) {
      await pool.query('UPDATE users SET otp_code_hash = NULL, otp_expires = NULL, otp_attempts = 0 WHERE id = $1', [user.id]);
      return res.status(502).json({
        error: 'Email delivery failed',
        detail: process.env.NODE_ENV === 'development' ? sendResult.error : undefined
      });
    }

    return res.json({
      ok: true,
      message: `OTP resent to ${user.email || username}`
    });
  } catch (err) {
    console.error('Resend OTP error:', err);
    return res.status(500).json({ error: 'Resend failed' });
  }
});

// Login endpoint
app.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Missing credentials' });

  try {
    const result = await pool.query('SELECT username, password_hash, is_admin, is_paid, is_verified FROM users WHERE username = $1', [username]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const row = result.rows[0];
    const same = await new Promise((resolve, reject) => {
      bcrypt.compare(password, row.password_hash, (err, same) => err ? reject(err) : resolve(same));
    });

    if (!same) return res.status(401).json({ error: 'Invalid credentials' });
    if (!row.is_verified) return res.status(403).json({ error: 'Account not verified' });

    const token = generateToken({ username: row.username, isAdmin: row.is_admin });
    return res.json({ ok: true, token, user: { username: row.username, isAdmin: row.is_admin, isPaid: row.is_paid } });
  } catch (err) {
    console.error('Login error', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Create Checkout Session for subscription
app.post('/create-subscription-session', async (req, res) => {
  const { userId, plan } = req.body || {};
  if (!userId || !plan) return res.status(400).json({ error: 'Missing userId or plan' });

  try {
    const userResult = await pool.query('SELECT * FROM users WHERE username = $1', [userId]);
    if (userResult.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const user = userResult.rows[0];
    let customerId = user.stripe_customer_id;

    // Create or reuse Stripe customer
    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { username: userId }
      });
      customerId = customer.id;
      await pool.query('UPDATE users SET stripe_customer_id = $1 WHERE username = $2', [customerId, userId]);
    }

    const priceId = plan === 'yearly' ? process.env.STRIPE_PRICE_YEARLY_ID : process.env.STRIPE_PRICE_MONTHLY_ID;
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { userId: String(userId) },
      success_url: process.env.SUCCESS_URL,
      cancel_url: process.env.CANCEL_URL,
    });

    return res.json({ url: session.url, id: session.id });
  } catch (err) {
    console.error('create-subscription-session error', err);
    return res.status(500).json({ error: 'Stripe session creation failed' });
  }
});

// Upload a recording (protected)
app.post('/upload-recording', authenticateToken, upload.single('file'), async (req, res) => {
  const username = req.user && req.user.username;
  const { title, date, duration, notes } = req.body || {};
  if (!username) return res.status(400).json({ error: 'Missing username' });
  if (!req.file) return res.status(400).json({ error: 'Missing file' });

  try {
    const userResult = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (userResult.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const user = userResult.rows[0];

    // Enforce daily free recording limit (5 per day) for non-paid users
    if (!user.is_paid) {
      const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
      const todayEnd = Math.floor(new Date().setHours(23, 59, 59, 999) / 1000);
      const countResult = await pool.query(
        'SELECT COUNT(*) as cnt FROM recordings WHERE owner = $1 AND created_at BETWEEN $2 AND $3',
        [username, todayStart, todayEnd]
      );
      if (parseInt(countResult.rows[0].cnt) >= 5) {
        try { fs.unlinkSync(req.file.path); } catch (e) { }
        return res.status(403).json({ error: 'Free daily recording limit reached' });
      }
    }

    // Insert recording
    const result = await pool.query(
      'INSERT INTO recordings (owner, title, date, duration, filename, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [username, title || '', date || '', duration || '', req.file.filename, notes || '']
    );

    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    console.error('Upload error', err);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// List recordings (protected)
app.get('/recordings/:username', authenticateToken, async (req, res) => {
  const username = req.params.username;
  if (req.user.username !== username && !req.user.isAdmin) return res.status(403).json({ error: 'Forbidden' });

  try {
    const result = await pool.query(
      'SELECT id, owner, title, date, duration, filename, notes, created_at FROM recordings WHERE owner = $1 ORDER BY id DESC',
      [username]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('Recordings list error', err);
    return res.status(500).json({ error: 'DB error' });
  }
});

// Download recording file (protected)
app.get('/download/recording/:id', authenticateToken, async (req, res) => {
  const id = req.params.id;
  const requester = req.user && req.user.username;

  try {
    const result = await pool.query('SELECT * FROM recordings WHERE id = $1', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Recording not found' });

    const row = result.rows[0];
    if (row.owner !== requester && !req.user.isAdmin) return res.status(403).json({ error: 'Forbidden' });

    const fp = path.join(uploadsDir, row.filename);
    return res.sendFile(fp);
  } catch (err) {
    console.error('Download error', err);
    return res.status(500).json({ error: 'DB error' });
  }
});

// Fetch user
app.get('/user/:username', async (req, res) => {
  const username = req.params.username;

  try {
    const result = await pool.query(
      'SELECT username, is_admin, is_paid, stripe_customer_id, subscription_id, subscription_status, subscription_current_period_end FROM users WHERE username = $1',
      [username]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('User fetch error', err);
    return res.status(500).json({ error: 'DB error' });
  }
});

// Webhook handler
app.post('/webhook', bodyParser.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed.', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const userId = session.metadata && session.metadata.userId;
        const subscriptionId = session.subscription || null;
        const customerId = session.customer || null;
        if (userId) {
          await pool.query(
            'UPDATE users SET is_paid = true, stripe_customer_id = $1, subscription_id = $2, subscription_status = $3 WHERE username = $4',
            [customerId, subscriptionId, 'active', userId]
          );
        }
        break;
      }
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        const subscriptionId = invoice.subscription;
        if (subscriptionId) {
          const userResult = await pool.query('SELECT username FROM users WHERE subscription_id = $1', [subscriptionId]);
          if (userResult.rows.length > 0) {
            await pool.query('UPDATE users SET is_paid = true, subscription_status = $1 WHERE username = $2', [invoice.status, userResult.rows[0].username]);
          }
        }
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.created': {
        const subscription = event.data.object;
        const subscriptionId = subscription.id;
        const customerId = subscription.customer;
        const status = subscription.status;
        const periodEnd = subscription.current_period_end;
        const userResult = await pool.query('SELECT username FROM users WHERE stripe_customer_id = $1', [customerId]);
        if (userResult.rows.length > 0) {
          await pool.query(
            'UPDATE users SET subscription_id = $1, subscription_status = $2, subscription_current_period_end = $3, is_paid = $4 WHERE username = $5',
            [subscriptionId, status, periodEnd, status === 'active', userResult.rows[0].username]
          );
        }
        break;
      }
      default:
        break;
    }
  } catch (err) {
    console.error('Error handling webhook event:', err);
  }

  res.json({ received: true });
});

// Admin: mark user as paid
app.post('/admin/mark-paid', async (req, res) => {
  const { username } = req.body || {};
  if (!username) return res.status(400).json({ error: 'Missing username' });

  try {
    await pool.query('UPDATE users SET is_paid = true, subscription_status = $1 WHERE username = $2', ['manual', username]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Mark paid error', err);
    return res.status(500).json({ error: 'DB error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
