const express = require('express');
const cors = require('cors');
const path = require('path');
const os = require('os');
const { Pool } = require('pg');
const { Resend } = require('resend');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

// ---------- MIDDLEWARE ----------
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(__dirname));

// ---------- POSTGRESQL ----------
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
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_access (
        email TEXT PRIMARY KEY,
        status TEXT DEFAULT 'active'
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS training_data (
        id BIGINT PRIMARY KEY,
        prompt TEXT,
        response TEXT,
        intervene_response TEXT,
        intervene_active BOOLEAN DEFAULT false,
        image_url TEXT,
        video_url TEXT
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_activities (
        id BIGINT PRIMARY KEY,
        "user" TEXT,
        module TEXT,
        detail TEXT,
        time TEXT,
        preview_image TEXT,
        preview_video TEXT
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pending_messages (
        id BIGINT PRIMARY KEY,
        user_email TEXT,
        user_name TEXT,
        message TEXT,
        admin_reply TEXT,
        status TEXT DEFAULT 'pending',
        created_at BIGINT,
        replied_at BIGINT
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
    console.log('✅ Database ተዘጋጅቷል');
  } catch (err) {
    console.error('❌ Database init error:', err.message);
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

// ---------- RESEND EMAIL ----------
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM || 'AI Training Center <onboarding@resend.dev>';
const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

if (resend) {
  console.log('✅ Resend Email ዝግጁ ነው።');
} else {
  console.warn('⚠️ RESEND_API_KEY አልተዘጋጀም — ኢሜይል አይሰራም።');
}

// ---------- GEMINI AI ----------
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
let geminiModel = null;

if (GEMINI_API_KEY) {
  try {
    const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    geminiModel = genAI.getGenerativeModel({
      model: 'gemini-2.0-flash',
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    });
    console.log('✅ Gemini 2.0 Flash ዝግጁ ነው።');
  } catch (err) {
    console.error('❌ Gemini init error:', err.message);
  }
} else {
  console.warn('⚠️ GEMINI_API_KEY አልተዘጋጀም — AI Chat ያለ AI ይሰራል።');
}

let otpStore = {};

// ---------- ROUTES ----------
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// ---------- 1. SEND OTP ----------
app.post('/api/send-otp', async (req, res) => {
  const { email, name } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  if (!resend) return res.status(500).json({ error: 'RESEND_API_KEY አልተዘጋጀም' });

  const cleanEmail = String(email).trim().toLowerCase();
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  otpStore[cleanEmail] = { code: otp, expiresAt: Date.now() + 10 * 60 * 1000 };

  try {
    await resend.emails.send({
      from: EMAIL_FROM,
      to: cleanEmail,
      subject: 'የማረጋገጫ ኮድ - AI Training Center',
      html: `
        <div style="font-family: system-ui, sans-serif; max-width: 480px; margin: auto; padding: 24px; background: #0b1120; color: #f8fafc; border-radius: 12px;">
          <h2 style="color: #60a5fa;">AI Training & Management</h2>
          <p>ሰላም ${name || 'ተጠቃሚ'}፣</p>
          <p>የማረጋገጫ ኮድዎ፦</p>
          <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #4ade80; background: #020617; padding: 18px; text-align: center; border-radius: 8px; border: 1px solid #334155;">${otp}</div>
          <p style="margin-top: 18px; color: #94a3b8; font-size: 14px;">ኮዱ ለ10 ደቂቃ ይሰራል። ካላጠየቁት ይህን ኢሜይል ችላ ይበሉ።</p>
        </div>
      `
    });
    console.log(`✅ OTP ወደ ${cleanEmail} ተልኳል`);
    res.json({ success: true });
  } catch (err) {
    console.error('❌ OTP መላክ አልተሳካም:', err.message);
    res.status(500).json({ error: 'ኢሜይል መላክ አልተሳካም: ' + err.message });
  }
});

// ---------- 2. VERIFY OTP ----------
app.post('/api/verify-otp', (req, res) => {
  const { email, code } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const record = otpStore[cleanEmail];

  if (!record) return res.status(400).json({ error: 'OTP አልተገኘም' });
  if (Date.now() > record.expiresAt) {
    delete otpStore[cleanEmail];
    return res.status(400).json({ error: 'OTP ጊዜው አልፏል' });
  }
  if (record.code !== String(code).trim()) {
    return res.status(400).json({ error: 'ኮድ የተሳሳተ ነው' });
  }

  delete otpStore[cleanEmail];
  res.json({ success: true });
});

// ---------- 3. USERS ----------
app.get('/api/users', async (req, res) => {
  try {
    const usersRes = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
    const accessRes = await pool.query('SELECT * FROM user_access');
    const accessMap = {};
    accessRes.rows.forEach(r => { accessMap[r.email] = r.status; });

    const result = usersRes.rows.map(u => ({
      firstName: u.first_name,
      lastName: u.last_name,
      phone: u.phone,
      email: u.email,
      status: accessMap[u.email] || u.status || 'active'
    }));
    res.json(result);
  } catch (err) {
    console.error('users error:', err.message);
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
  } catch (err) {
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
      [firstName || '', lastName || '', phone || '', cleanEmail, password, Date.now()]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('signup error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 4. LOGIN ----------
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  try {
    const r = await pool.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
    const user = r.rows[0];
    if (!user || user.password !== password) {
      return res.status(401).json({ error: 'የተሳሳተ email ወይም password' });
    }
    res.json({
      success: true,
      user: { firstName: user.first_name, lastName: user.last_name, email: user.email }
    });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 5. MODULE CONTROLS ----------
app.get('/api/module-controls', async (req, res) => {
  try {
    res.json(await getSetting('module_controls'));
  } catch {
    res.json({ chat: 'allowed', photo: 'allowed', video: 'allowed' });
  }
});
app.post('/api/module-controls', async (req, res) => {
  try {
    const current = (await getSetting('module_controls')) || {};
    const updated = { ...current, ...(req.body || {}) };
    await setSetting('module_controls', updated);
    res.json({ success: true, ...updated });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 6. ADMIN PROFILE ----------
app.get('/api/admin-profile', async (req, res) => {
  try {
    res.json(await getSetting('admin_profile'));
  } catch {
    res.json({ name: 'Admin', bio: '', photoUrl: '' });
  }
});
app.post('/api/admin-profile', async (req, res) => {
  try {
    const current = (await getSetting('admin_profile')) || {};
    const updated = { ...current, ...(req.body || {}) };
    await setSetting('admin_profile', updated);
    res.json({ success: true, ...updated });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 7. TRAINING ----------
app.get('/api/training', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM training_data ORDER BY id DESC');
    const items = r.rows.map(t => ({
      id: Number(t.id),
      prompt: t.prompt,
      response: t.response,
      interveneResponse: t.intervene_response,
      interveneActive: t.intervene_active,
      imageUrl: t.image_url,
      videoUrl: t.video_url
    }));
    res.json(items);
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
  } catch (err) {
    console.error('training insert:', err.message);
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

// ---------- 8. USER ACTIVITIES ----------
app.get('/api/user-activities', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM user_activities ORDER BY id DESC LIMIT 100');
    const items = r.rows.map(a => ({
      id: Number(a.id),
      user: a.user,
      module: a.module,
      detail: a.detail,
      time: a.time,
      previewImage: a.preview_image,
      previewVideo: a.preview_video
    }));
    res.json(items);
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
  } catch (err) {
    console.error('activity insert:', err.message);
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

// ---------- 9. BACKGROUNDS ----------
app.get('/api/backgrounds', async (req, res) => {
  try {
    res.json(await getSetting('backgrounds'));
  } catch {
    res.json({
      bodyColor: '#0b1120', bodyImage: '',
      formColor: '#182234', formImage: '',
      frameColor: '#020617', frameImage: ''
    });
  }
});
app.post('/api/backgrounds', async (req, res) => {
  try {
    const current = (await getSetting('backgrounds')) || {};
    const updated = { ...current, ...(req.body || {}) };
    await setSetting('backgrounds', updated);
    res.json({ success: true, ...updated });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 10. AI CHAT (Queue + Admin Intervene + Gemini) ----------
app.post('/api/chat', async (req, res) => {
  const { message, userEmail, userName } = req.body || {};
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
          videoUrl: matched.video_url || null,
          source: 'intervene'
        });
      }
      return res.json({
        reply: matched.response,
        imageUrl: matched.image_url || null,
        videoUrl: matched.video_url || null,
        source: 'training'
      });
    }

    const pendingId = Date.now();
    await pool.query(
      `INSERT INTO pending_messages (id, user_email, user_name, message, status, created_at)
       VALUES ($1, $2, $3, $4, 'pending', $5)`,
      [pendingId, userEmail || '', userName || '', message, Date.now()]
    );

    res.json({
      reply: `ጥያቄህ "${message}" ደርሶኛል። አድሚኑ በ2 ደቂቃ ውስጥ ምላሽ ይሰጣል።`,
      imageUrl: null,
      videoUrl: null,
      source: 'queued',
      pendingId
    });

    setTimeout(async () => {
      try {
        const check = await pool.query(
          'SELECT * FROM pending_messages WHERE id = $1',
          [pendingId]
        );
        const row = check.rows[0];

        if (row && row.status === 'pending' && !row.admin_reply) {
          if (geminiModel) {
            try {
              const result = await geminiModel.generateContent(message);
              const reply = result.response.text();
              await pool.query(
                `UPDATE pending_messages SET admin_reply = $1, status = 'gemini', replied_at = $2 WHERE id = $3`,
                [reply, Date.now(), pendingId]
              );
              console.log(`✅ Gemini መልስ ሰጠ (${pendingId})`);
            } catch (aiErr) {
              console.error('❌ Gemini error:', aiErr.message);
            }
          }
        }
      } catch (err) {
        console.error('Queue check error:', err.message);
      }
    }, 2 * 60 * 1000);

  } catch (err) {
    console.error('chat error:', err.message);
    res.json({ reply: 'ሰርቨር ስህተት ተፈጥሯል።', imageUrl: null, videoUrl: null });
  }
});

// ---------- 11. CHAT STATUS ----------
app.get('/api/chat-status/:id', async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT * FROM pending_messages WHERE id = $1',
      [req.params.id]
    );
    const row = r.rows[0];
    if (!row) return res.json({ status: 'not_found' });

    if (row.admin_reply) {
      return res.json({
        status: row.status,
        reply: row.admin_reply,
        replied: true
      });
    }

    const elapsed = Date.now() - Number(row.created_at);
    const remaining = Math.max(0, 2 * 60 * 1000 - elapsed);
    res.json({
      status: 'pending',
      replied: false,
      remainingSeconds: Math.ceil(remaining / 1000)
    });
  } catch {
    res.json({ status: 'error' });
  }
});

// ---------- 12. ADMIN PENDING MESSAGES ----------
app.get('/api/admin/pending', async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT * FROM pending_messages WHERE status = 'pending' ORDER BY created_at DESC LIMIT 50`
    );
    res.json(r.rows);
  } catch {
    res.json([]);
  }
});

// ---------- 13. ADMIN INTERVENE ----------
app.post('/api/admin/intervene', async (req, res) => {
  const { pendingId, reply } = req.body || {};
  if (!pendingId || !reply) return res.status(400).json({ error: 'pendingId እና reply ያስፈልጋሉ' });

  try {
    await pool.query(
      `UPDATE pending_messages SET admin_reply = $1, status = 'admin', replied_at = $2 WHERE id = $3`,
      [reply, Date.now(), pendingId]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

// ---------- 14. AI IMAGE GENERATION ----------
app.post('/api/ai-image', async (req, res) => {
  const { prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'Prompt ያስፈልጋል' });
  res.json({
    success: true,
    imageUrl: `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512&nologo=true`
  });
});

// ---------- START ----------
initDb().then(() => {
  app.listen(PORT, HOST, () => {
    const nets = os.networkInterfaces();
    let localIP = 'localhost';
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          localIP = net.address;
          break;
        }
      }
    }
    console.log('================================================');
    console.log('✅ AI Portal Server ተጀምሯል!');
    console.log(`   በዚህ ኮምፒውተር:   http://localhost:${PORT}`);
    console.log(`   በሌላ መሳሪያ:     http://${localIP}:${PORT}`);
    console.log(`   Admin Panel:    http://${localIP}:${PORT}/admin`);
    console.log('================================================');
  });
});
