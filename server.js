const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');
const os = require('os');
const { Pool } = require('pg');
const { Resend } = require('resend');
const { GoogleGenerativeAI } = require('@google/generative-ai');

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
      admin_profile: { name: 'Admin', bio: ' አዱኛው ማዕከል  በደህና መጡ', photoUrl: '' },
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

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM || 'AI Training Center <onboarding@resend.dev>';
const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
async function askGeminiWithFallback(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const client = new GoogleGenerativeAI(apiKey);
  for (const modelName of GEMINI_MODELS) {
    try {
      const model = client.getGenerativeModel({
        model: modelName,
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      });
      const result = await model.generateContent(prompt);
      const text = result?.response?.text?.();
      if (text && text.trim()) return text.trim();
    } catch (err) {
      console.warn(`Gemini ${modelName} error:`, err.message);
    }
  }
  return null;
}

async function generateWithGeminiImageAPI(englishPrompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  // 1) Gemini native image generation (responseModalities: IMAGE)
  const geminiImageModels = ['gemini-2.0-flash-exp-image-generation', 'gemini-2.5-flash-image'];
  for (const model of geminiImageModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: englishPrompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`Gemini image ${model} HTTP ${res.status}:`, errText.slice(0, 200));
        continue;
      }
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      for (const p of parts) {
        const inline = p.inlineData || p.inline_data;
        if (inline?.data) {
          const mime = inline.mimeType || inline.mime_type || 'image/png';
          return `data:${mime};base64,${inline.data}`;
        }
      }
    } catch (err) {
      console.warn(`Gemini image ${model} failed:`, err.message);
    }
  }

  // 2) Imagen predict endpoint fallback
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt: englishPrompt }],
        parameters: { sampleCount: 1, aspectRatio: '1:1' }
      })
    });
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      if (b64) return `data:image/png;base64,${b64}`;
    } else {
      const errText = await res.text().catch(() => '');
      console.warn(`Imagen HTTP ${res.status}:`, errText.slice(0, 200));
    }
  } catch (err) {
    console.warn('Imagen failed:', err.message);
  }

  return null;
}

const otpStore = new Map();

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

app.post('/api/send-otp', async (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  const cleanEmail = String(email).trim().toLowerCase();
  const otp = String(crypto.randomInt(100000, 1000000));
  otpStore.set(cleanEmail, { code: otp, expiresAt: Date.now() + 10 * 60 * 1000 });
  res.json({ success: true, otp, directOtp: true, emailSent: false, emailError: null });
});

app.post('/api/verify-otp', (req, res) => {
  const { email, code } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const record = otpStore.get(cleanEmail);
  if (!record) return res.status(400).json({ error: 'OTP አልተገኘም' });
  if (Date.now() > record.expiresAt) {
    otpStore.delete(cleanEmail);
    return res.status(400).json({ error: 'OTP ጊዜው አልፏል' });
  }
  if (record.code !== String(code || '').trim()) return res.status(400).json({ error: 'ኮድ የተሳሳተ ነው' });
  otpStore.delete(cleanEmail);
  res.json({ success: true });
});

app.get('/api/users', async (req, res) => {
  try {
    const usersRes = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
    const accessRes = await pool.query('SELECT * FROM user_access');
    const accessMap = {};
    accessRes.rows.forEach(r => { accessMap[r.email] = r.status; });
    res.json(usersRes.rows.map(u => ({
      firstName: u.first_name, lastName: u.last_name, phone: u.phone, email: u.email,
      status: accessMap[u.email] || u.status || 'active'
    })));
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
  } catch {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/signup', async (req, res) => {
  const { firstName, lastName, phone, email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email እና password ያስፈልጋሉ' });
  const cleanEmail = String(email).trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ code: 'INVALID_EMAIL', error: 'የተሳሳተ ኢሜይል ነው! ትክክለኛ ኢሜይል ያስገቡ።' });
  }
  try {
    const exists = await pool.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    if (exists.rows.length) {
      return res.status(409).json({ code: 'ALREADY_REGISTERED', error: 'ይህ ኢሜይል ቀድሞ ተመዝግቧል! እባክዎ Login ይበሉ።' });
    }
    await pool.query(
      `INSERT INTO users (first_name, last_name, phone, email, password, status, created_at)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)`,
      [firstName || '', lastName || '', phone || '', cleanEmail, password, Date.now()]
    );
    res.json({ success: true, message: 'በተሳካ ሁኔታ ተመዝግቧል።' });
  } catch (err) {
    console.error('signup error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!cleanEmail || !emailRegex.test(cleanEmail)) {
    return res.status(400).json({ code: 'INVALID_EMAIL', error: 'የተሳሳተ ኢሜይል ነው! ትክክለኛ ኢሜይል ያስገቡ።' });
  }
  if (!password) return res.status(400).json({ code: 'MISSING_PASSWORD', error: 'Password ያስፈልጋል!' });
  try {
    const r = await pool.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
    const user = r.rows[0];
    if (!user) return res.status(404).json({ code: 'NOT_REGISTERED', error: 'ያልተመዘገበ ኢሜይል ነው! እባክዎ መጀመሪያ ይመዝገቡ (Sign Up)።' });
    if (user.password !== password) return res.status(401).json({ code: 'WRONG_PASSWORD', error: 'የተሳሳተ password ነው! እንደገና ይሞክሩ።' });
    res.json({
      success: true, registered: true, message: 'ተመዝግቧል! የማረጋገጫ ኮድ (OTP) እየተላከ ነው...',
      user: { firstName: user.first_name, lastName: user.last_name, email: user.email }
    });
  } catch (err) {
    console.error('login error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/module-controls', async (req, res) => {
  try { res.json(await getSetting('module_controls')); }
  catch { res.json({ chat: 'allowed', photo: 'allowed', video: 'allowed' }); }
});
app.post('/api/module-controls', async (req, res) => {
  try {
    const updated = { ...((await getSetting('module_controls')) || {}), ...(req.body || {}) };
    await setSetting('module_controls', updated);
    res.json({ success: true, ...updated });
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.get('/api/admin-profile', async (req, res) => {
  try { res.json(await getSetting('admin_profile')); }
  catch { res.json({ name: 'Admin', bio: '', photoUrl: '' }); }
});
app.post('/api/admin-profile', async (req, res) => {
  try {
    const updated = { ...((await getSetting('admin_profile')) || {}), ...(req.body || {}) };
    await setSetting('admin_profile', updated);
    res.json({ success: true, ...updated });
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.get('/api/training', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM training_data ORDER BY id DESC');
    res.json(r.rows.map(t => ({
      id: Number(t.id), prompt: t.prompt, response: t.response,
      interveneResponse: t.intervene_response, interveneActive: t.intervene_active,
      imageUrl: t.image_url, videoUrl: t.video_url
    })));
  } catch { res.json([]); }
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
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.delete('/api/training/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM training_data WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.get('/api/user-activities', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM user_activities ORDER BY id DESC LIMIT 100');
    res.json(r.rows.map(a => ({
      id: Number(a.id), user: a.user, module: a.module, detail: a.detail,
      time: a.time, previewImage: a.preview_image, previewVideo: a.preview_video
    })));
  } catch { res.json([]); }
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
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.get('/api/backgrounds', async (req, res) => {
  try { res.json(await getSetting('backgrounds')); }
  catch { res.json({ bodyColor: '#0b1120', bodyImage: '', formColor: '#182234', formImage: '', frameColor: '#020617', frameImage: '' }); }
});
app.post('/api/backgrounds', async (req, res) => {
  try {
    const updated = { ...((await getSetting('backgrounds')) || {}), ...(req.body || {}) };
    await setSetting('backgrounds', updated);
    res.json({ success: true, ...updated });
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.post('/api/chat', async (req, res) => {
  const { message, userEmail, userName } = req.body || {};
  const cleanMsg = String(message || '').trim();
  const q = cleanMsg.toLowerCase();
  if (!cleanMsg) return res.status(400).json({ reply: 'እባክዎ ጥያቄ ያስገቡ።', imageUrl: null, videoUrl: null });

  try {
    const r = await pool.query('SELECT * FROM training_data');
    const matched = r.rows.find(item => {
      const p = String(item.prompt || '').trim().toLowerCase();
      return p && (q === p || (p.length >= 4 && q.includes(p)));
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
      [pendingId, userEmail || '', userName || '', cleanMsg, Date.now()]
    );

    res.json({
      reply: `ጥያቄህ "${cleanMsg}" ደርሶኛል። በ2 ደቂቃ ውስጥ ምላሽ ይሰጣል።`,
      imageUrl: null,
      videoUrl: null,
      source: 'queued',
      pendingId
    });

    setTimeout(async () => {
      try {
        const check = await pool.query('SELECT * FROM pending_messages WHERE id = $1', [pendingId]);
        const row = check.rows[0];
        if (row && row.status === 'pending' && !row.admin_reply) {
          const aiReply = await askGeminiWithFallback(cleanMsg);
          if (aiReply) {
            await pool.query(
              `UPDATE pending_messages SET admin_reply = $1, status = 'gemini', replied_at = $2 WHERE id = $3`,
              [aiReply, Date.now(), pendingId]
            );
            console.log(`✅ Gemini መልስ ሰጠ (${pendingId})`);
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

app.get('/api/chat-status/:id', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM pending_messages WHERE id = $1', [req.params.id]);
    const row = r.rows[0];
    if (!row) return res.json({ status: 'not_found' });

    if (row.admin_reply) {
      return res.json({ status: row.status, reply: row.admin_reply, replied: true });
    }

    const elapsed = Date.now() - Number(row.created_at);
    const twoMinutes = 2 * 60 * 1000;

    if (elapsed >= twoMinutes && !row.admin_reply) {
      const aiReply = await askGeminiWithFallback(row.message);
      const finalReply = aiReply || 'አድሚኑ መልስ አልሰጠም፤ እባክዎ በ Render ላይ GEMINI_API_KEY ያረጋግጡ።';
      const status = aiReply ? 'gemini' : 'timeout';
      await pool.query(
        `UPDATE pending_messages SET admin_reply = $1, status = $2, replied_at = $3 WHERE id = $4`,
        [finalReply, status, Date.now(), row.id]
      );
      return res.json({ status, reply: finalReply, replied: true });
    }

    res.json({ status: 'pending', replied: false, remainingSeconds: Math.ceil((twoMinutes - elapsed) / 1000) });
  } catch {
    res.json({ status: 'error' });
  }
});

app.get('/api/admin/pending', async (req, res) => {
  try {
    const r = await pool.query(`SELECT * FROM pending_messages WHERE status = 'pending' ORDER BY created_at DESC LIMIT 50`);
    res.json(r.rows);
  } catch { res.json([]); }
});

app.post('/api/admin/intervene', async (req, res) => {
  const { pendingId, reply } = req.body || {};
  if (!pendingId || !reply) return res.status(400).json({ error: 'pendingId እና reply ያስፈልጋሉ' });
  try {
    await pool.query(
      `UPDATE pending_messages SET admin_reply = $1, status = 'admin', replied_at = $2 WHERE id = $3`,
      [reply, Date.now(), pendingId]
    );
    res.json({ success: true });
  } catch { res.status(500).json({ error: 'Database error' }); }
});

app.post('/api/ai-image', async (req, res) => {
  const { prompt } = req.body || {};
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) return res.status(400).json({ error: 'Prompt ያስፈልጋል' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(400).json({ success: false, error: 'GEMINI_API_KEY በRender ላይ የለም።' });
  }

  let imageQuery = cleanPrompt;
  const translated = await askGeminiWithFallback(
    `Write one clear English image prompt for: ${cleanPrompt}. Include exact count and genders of people, clothing, bed/setting, realistic photo.`
  );
  if (translated) imageQuery = translated.replace(/["\n]+/g, ' ').trim().slice(0, 260);

  const geminiDataUrl = await generateWithGeminiImageAPI(imageQuery);
  if (geminiDataUrl) {
    return res.json({ success: true, imageUrl: geminiDataUrl, provider: 'gemini' });
  }

  return res.status(503).json({
    success: false,
    error: 'የGemini API keyህ ምስል ማመንጨት አልቻለም (billing/model access ያስፈልገዋል)።'
  });
});

app.post('/api/media/:type', async (req, res) => {
  const type = req.params.type === 'video' ? 'Video Editor' : 'Photo Editor';
  const { user, detail, time, previewImage, previewVideo } = req.body || {};
  const id = Date.now();
  try {
    await pool.query(
      `INSERT INTO user_activities (id, "user", module, detail, time, preview_image, preview_video)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, user || 'User', type, detail || '', time || new Date().toLocaleTimeString(), previewImage || '', previewVideo || '']
    );
    res.json({ success: true, id, module: type });
  } catch (err) {
    console.error('media post error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/media/:type', async (req, res) => {
  const type = req.params.type === 'video' ? 'Video Editor' : 'Photo Editor';
  try {
    const r = await pool.query(`SELECT * FROM user_activities WHERE module = $1 ORDER BY id DESC LIMIT 50`, [type]);
    res.json(r.rows);
  } catch (err) {
    console.error('media get error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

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
