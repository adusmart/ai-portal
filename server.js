const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(__dirname));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('render.com')
    ? { rejectUnauthorized: false }
    : false
});

async function initDb() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        phone TEXT,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        created_at BIGINT
      );
      CREATE TABLE IF NOT EXISTS user_access (
        email TEXT PRIMARY KEY,
        status TEXT DEFAULT 'active'
      );
      CREATE TABLE IF NOT EXISTS training_data (
        id BIGINT PRIMARY KEY,
        prompt TEXT,
        response TEXT,
        intervene_response TEXT,
        intervene_active BOOLEAN DEFAULT false,
        image_url TEXT,
        video_url TEXT
      );
      CREATE TABLE IF NOT EXISTS user_activities (
        id BIGINT PRIMARY KEY,
        "user" TEXT,
        module TEXT,
        detail TEXT,
        time TEXT,
        preview_image TEXT,
        preview_video TEXT
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL
      );
    `);

    const defaults = {
      module_controls: { chat: 'allowed', photo: 'allowed', video: 'allowed' },
      admin_profile: {
        name: 'Admin',
        bio: 'ወደ አዱኛው የሶስተኛ ዓመት የ AI ማሰልጠኛ ማዕከል እንኳን በደህና መጡ',
        photoUrl: ''
      },
      backgrounds: {
        bodyColor: '#0b1120', bodyImage: '',
        formColor: '#182234', formImage: '',
        frameColor: '#020617', frameImage: ''
      }
    };

    for (const [key, val] of Object.entries(defaults)) {
      await pool.query(
        `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(val)]
      );
    }
  } catch (err) {
    console.error('Database init error:', err.message);
  }
}

async function getSetting(key) {
  const r = await pool.query('SELECT value FROM settings WHERE key = $1', [key]);
  return r.rows[0] ? r.rows[0].value : null;
}

async function setSetting(key, value) {
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2`,
    [key, JSON.stringify(value)]
  );
}

const GMAIL_USER = process.env.GMAIL_USER || '';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || '';

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD }
});

let otpStore = {};

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

app.post('/api/send-otp', async (req, res) => {
  const { email, name } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  const cleanEmail = String(email).trim().toLowerCase();
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  otpStore[cleanEmail] = { code: otp, expiresAt: Date.now() + 10 * 60 * 1000 };

  try {
    await transporter.sendMail({
      from: `"AI Training Center" <${GMAIL_USER}>`,
      to: cleanEmail,
      subject: 'የማረጋገጫ ኮድ - AI Training Center',
      html: `<div style="font-family:sans-serif;padding:20px;background:#0b1120;color:#f8fafc;border-radius:10px;">
        <h3>ሰላም ${name || 'ተጠቃሚ'}</h3>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;color:#4ade80;">${otp}</div>
      </div>`
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'ኢሜይል መላክ አልተሳካም: ' + err.message });
  }
});

app.post('/api/verify-otp', (req, res) => {
  const { email, code } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const record = otpStore[cleanEmail];
  if (!record || Date.now() > record.expiresAt || record.code !== String(code).trim()) {
    return res.status(400).json({ error: 'ኮድ የተሳሳተ ነው ወይም ጊዜው አልፏል' });
  }
  delete otpStore[cleanEmail];
  res.json({ success: true });
});

app.get('/api/users', async (req, res) => {
  try {
    const usersRes = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
    const accessRes = await pool.query('SELECT * FROM user_access');
    const accessMap = {};
    accessRes.rows.forEach(r => { accessMap[r.email] = r.status; });
    res.json(usersRes.rows.map(u => ({
      firstName: u.first_name,
      lastName: u.last_name,
      phone: u.phone,
      email: u.email,
      status: accessMap[u.email] || u.status || 'active'
    })));
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/users/access', async (req, res) => {
  const { email, status } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  const cleanEmail = String(email).trim().toLowerCase();
  try {
    await pool.query(
      `INSERT INTO user_access (email, status) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET status = $2`,
      [cleanEmail, status || 'active']
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/signup', async (req, res) => {
  const { firstName, lastName, phone, email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email እና password ያስፈልጋሉ' });
  const cleanEmail = String(email).trim().toLowerCase();
  try {
    const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [cleanEmail]);
    if (exists.rows.length) return res.status(409).json({ error: 'ይህ email አስቀድሞ ተመዝግቧል' });
    await pool.query(
      `INSERT INTO users (first_name, last_name, phone, email, password, status, created_at)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)`,
      [firstName || '', lastName || '', phone || '', cleanEmail, String(password), Date.now()]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  try {
    const r = await pool.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
    const user = r.rows[0];
    if (!user || user.password !== String(password)) {
      return res.status(401).json({ error: 'የተሳሳተ email ወይም password' });
    }
    const accessRes = await pool.query('SELECT status FROM user_access WHERE email = $1', [cleanEmail]);
    const status = accessRes.rows[0]?.status || user.status || 'active';
    if (status === 'blocked' || status === 'suspended') {
      return res.status(403).json({ error: 'አካውንትዎ ታግዷል' });
    }
    res.json({
      success: true,
      user: { firstName: user.first_name, lastName: user.last_name, email: user.email, status }
    });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/module-controls', async (req, res) => {
  res.json((await getSetting('module_controls')) || { chat: 'allowed', photo: 'allowed', video: 'allowed' });
});

app.post('/api/module-controls', async (req, res) => {
  const current = (await getSetting('module_controls')) || {};
  const updated = { ...current, ...(req.body || {}) };
  await setSetting('module_controls', updated);
  res.json({ success: true, ...updated });
});

app.get('/api/admin-profile', async (req, res) => {
  res.json((await getSetting('admin_profile')) || { name: 'Admin', bio: '', photoUrl: '' });
});

app.post('/api/admin-profile', async (req, res) => {
  const current = (await getSetting('admin_profile')) || {};
  const updated = { ...current, ...(req.body || {}) };
  await setSetting('admin_profile', updated);
  res.json({ success: true, ...updated });
});

app.get('/api/training', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM training_data ORDER BY id DESC');
    res.json(r.rows.map(t => ({
      id: Number(t.id),
      prompt: t.prompt,
      response: t.response,
      interveneResponse: t.intervene_response,
      interveneActive: t.intervene_active,
      imageUrl: t.image_url,
      videoUrl: t.video_url
    })));
  } catch {
    res.json([]);
  }
});

app.post('/api/training', async (req, res) => {
  const b = req.body || {};
  const id = b.id || Date.now();
  try {
    await pool.query(
      `INSERT INTO training_data (id, prompt, response, intervene_response, intervene_active, image_url, video_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, b.prompt || '', b.response || '', b.interveneResponse || '', !!b.interveneActive, b.imageUrl || '', b.videoUrl || '']
    );
    res.json({ success: true, entry: { id, ...b } });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.patch('/api/training/:id/intervene', async (req, res) => {
  try {
    const r = await pool.query(
      'UPDATE training_data SET intervene_active = NOT intervene_active WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'አልተገኘም' });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.delete('/api/training/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM training_data WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/user-activities', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM user_activities ORDER BY id DESC LIMIT 100');
    res.json(r.rows.map(a => ({
      id: Number(a.id),
      user: a.user,
      module: a.module,
      detail: a.detail,
      time: a.time,
      previewImage: a.preview_image,
      previewVideo: a.preview_video
    })));
  } catch {
    res.json([]);
  }
});

app.post('/api/user-activities', async (req, res) => {
  const b = req.body || {};
  const id = b.id || Date.now();
  try {
    await pool.query(
      `INSERT INTO user_activities (id, "user", module, detail, time, preview_image, preview_video)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, b.user || '', b.module || '', b.detail || '', b.time || '', b.previewImage || '', b.previewVideo || '']
    );
    await pool.query(
      `DELETE FROM user_activities WHERE id NOT IN (
        SELECT id FROM user_activities ORDER BY id DESC LIMIT 200
      )`
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.delete('/api/user-activities', async (req, res) => {
  try {
    await pool.query('DELETE FROM user_activities');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/backgrounds', async (req, res) => {
  res.json((await getSetting('backgrounds')) || {
    bodyColor: '#0b1120', bodyImage: '',
    formColor: '#182234', formImage: '',
    frameColor: '#020617', frameImage: ''
  });
});

app.post('/api/backgrounds', async (req, res) => {
  const current = (await getSetting('backgrounds')) || {};
  const updated = { ...current, ...(req.body || {}) };
  await setSetting('backgrounds', updated);
  res.json({ success: true, ...updated });
});

app.post('/api/chat', async (req, res) => {
  const { message } = req.body || {};
  const q = String(message || '').toLowerCase();
  try {
    const r = await pool.query('SELECT * FROM training_data');
    const matched = r.rows.find(item => {
      const p = String(item.prompt || '').toLowerCase();
      return p && (q.includes(p) || p.includes(q));
    });
    if (matched) {
      if (matched.intervene_active && matched.intervene_response) {
        return res.json({
          reply: `[ጣልቃ ገብ መልስ] ${matched.intervene_response}`,
          imageUrl: matched.image_url || null,
          videoUrl: matched.video_url || null
        });
      }
      return res.json({
        reply: matched.response,
        imageUrl: matched.image_url || null,
        videoUrl: matched.video_url || null
      });
    }
    res.json({
      reply: `ጥያቄህ "${message}" ደርሶኛል። አድሚኑ ገና ለዚህ ጥያቄ መልስ አልሰጠም።`,
      imageUrl: null,
      videoUrl: null
    });
  } catch {
    res.json({ reply: 'ሰርቨር ስህተት ተፈጥሯል።', imageUrl: null, videoUrl: null });
  }
});

initDb().then(() => {
  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
});
