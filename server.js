
const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; // ✅ ከሌላ ስልክ/ኮምፒውተር እንዲደረስ

// ---------- MIDDLEWARE ----------
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static files (adu.com, admin.html በዚህ folder ውስጥ ይሁኑ)
app.use(express.static(__dirname));

// ---------- IN-MEMORY STORAGE ----------
// ለምርት (production) ዳታቤዝ (MongoDB/PostgreSQL) ይጠቀሙ
let otpStore = {};                // { email: { code, expiresAt } }
let users = [];                   // [{ firstName, lastName, phone, email, password, status }]
let userAccess = {};              // { email: 'active' | 'blocked' | 'revoked' }
let moduleControls = { chat: 'allowed', photo: 'allowed', video: 'allowed' };
let adminProfile = {
  name: 'Admin',
  bio: 'ወደ አዱኛው የሶስተኛ ዓመት የ AI ማሰልጠኛ ማዕከል እንኳን በደህና መጡ',
  photoUrl: ''
};
let trainingData = [];            // [{ id, prompt, response, interveneResponse, interveneActive, imageUrl, videoUrl }]
let userActivities = [];          // [{ id, user, module, detail, time, previewImage, previewVideo }]
let backgroundSettings = {
  bodyColor: '#0b1120',
  bodyImage: '',
  formColor: '#182234',
  formImage: '',
  frameColor: '#020617',
  frameImage: ''
};

// ---------- GMAIL SMTP SETUP ----------
// ⚠️ እነዚህን በእራስዎ ይተኩ!
// Gmail App Password: https://myaccount.google.com/apppasswords
const GMAIL_USER = process.env.GMAIL_USER || 'your-email@gmail.com';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || 'your-16-char-app-password';

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false, // STARTTLS
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_APP_PASSWORD
  }
});

// ግንኙነት ማረጋገጥ
transporter.verify((error) => {
  if (error) {
    console.error('❌ Gmail SMTP ግንኙነት አልተሳካም:', error.message);
    console.error('   GMAIL_USER እና GMAIL_APP_PASSWORD ያረጋግጡ።');
  } else {
    console.log('✅ Gmail SMTP ዝግጁ ነው።');
  }
});

// ---------- ROOT ROUTES ----------
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'adu.com'));
});
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// ---------- 1. SEND OTP (እውነተኛ Gmail) ----------
app.post('/api/send-otp', async (req, res) => {
  const { email, name } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });

  const cleanEmail = String(email).trim().toLowerCase();
  const otp = String(Math.floor(100000 + Math.random() * 900000));

  otpStore[cleanEmail] = {
    code: otp,
    expiresAt: Date.now() + 10 * 60 * 1000 // 10 ደቂቃ
  };

  try {
    await transporter.sendMail({
      from: `"AI Training Center" <${GMAIL_USER}>`,
      to: cleanEmail,
      subject: 'የማረጋገጫ ኮድ - AI Training Center',
      html: `
        <div style="font-family: system-ui, sans-serif; max-width: 480px; margin: auto; padding: 24px; background: #0b1120; color: #f8fafc; border-radius: 12px;">
          <h2 style="color: #60a5fa;">AI Training & Management</h2>
          <p>ሰላም ${name || 'ተጠቃሚ'}፣</p>
          <p>የማረጋገጫ ኮድዎ፦</p>
          <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #4ade80; background: #020617; padding: 18px; text-align: center; border-radius: 8px; border: 1px solid #334155;">
            ${otp}
          </div>
          <p style="margin-top: 18px; color: #94a3b8; font-size: 14px;">
            ኮዱ ለ10 ደቂቃ ይሰራል። ካላጠየቁት ይህን ኢሜይል ችላ ይበሉ።
          </p>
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
app.get('/api/users', (req, res) => {
  const result = users.map(u => ({
    ...u,
    status: userAccess[u.email.toLowerCase()] || u.status || 'active'
  }));
  res.json(result);
});

app.post('/api/users/access', (req, res) => {
  const { email, status } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  const cleanEmail = String(email).trim().toLowerCase();
  userAccess[cleanEmail] = status || 'active';
  res.json({ success: true });
});

// ── ተጠቃሚ ለመመዝገብ (Sign Up) ──
app.post('/api/signup', (req, res) => {
  const { firstName, lastName, phone, email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email እና password ያስፈልጋሉ' });

  const cleanEmail = String(email).trim().toLowerCase();
  const exists = users.find(u => u.email.toLowerCase() === cleanEmail);
  if (exists) return res.status(409).json({ error: 'ይህ email አስቀድሞ ተመዝግቧል' });

  users.push({
    firstName: firstName || '',
    lastName: lastName || '',
    phone: phone || '',
    email: cleanEmail,
    password, // ⚠️ ለምርት bcrypt ይጠቀሙ
    status: 'active',
    createdAt: Date.now()
  });
  res.json({ success: true });
});

// ---------- 4. LOGIN ----------
app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = users.find(u => u.email.toLowerCase() === cleanEmail);
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'የተሳሳተ email ወይም password' });
  }
  res.json({ success: true, user: { firstName: user.firstName, lastName: user.lastName, email: user.email } });
});

// ---------- 5. MODULE CONTROLS ----------
app.get('/api/module-controls', (req, res) => res.json(moduleControls));
app.post('/api/module-controls', (req, res) => {
  moduleControls = { ...moduleControls, ...(req.body || {}) };
  res.json({ success: true, ...moduleControls });
});

// ---------- 6. ADMIN PROFILE ----------
app.get('/api/admin-profile', (req, res) => res.json(adminProfile));
app.post('/api/admin-profile', (req, res) => {
  adminProfile = { ...adminProfile, ...(req.body || {}) };
  res.json({ success: true, ...adminProfile });
});

// ---------- 7. TRAINING & INTERVENE ----------
app.get('/api/training', (req, res) => res.json(trainingData));
app.post('/api/training', (req, res) => {
  const entry = { id: Date.now(), ...(req.body || {}) };
  trainingData.push(entry);
  res.json({ success: true, entry });
});
app.patch('/api/training/:id/intervene', (req, res) => {
  const item = trainingData.find(t => String(t.id) === String(req.params.id));
  if (!item) return res.status(404).json({ error: 'አልተገኘም' });
  item.interveneActive = !item.interveneActive;
  res.json({ success: true, item });
});
app.delete('/api/training/:id', (req, res) => {
  trainingData = trainingData.filter(t => String(t.id) !== String(req.params.id));
  res.json({ success: true });
});

// ---------- 8. USER ACTIVITIES ----------
app.get('/api/user-activities', (req, res) => res.json(userActivities.slice(-100)));
app.post('/api/user-activities', (req, res) => {
  const entry = { id: Date.now(), ...(req.body || {}) };
  userActivities.push(entry);
  if (userActivities.length > 200) userActivities = userActivities.slice(-200);
  res.json({ success: true });
});
app.delete('/api/user-activities', (req, res) => {
  userActivities = [];
  res.json({ success: true });
});

// ---------- 9. BACKGROUNDS ----------
app.get('/api/backgrounds', (req, res) => res.json(backgroundSettings));
app.post('/api/backgrounds', (req, res) => {
  backgroundSettings = { ...backgroundSettings, ...(req.body || {}) };
  res.json({ success: true, ...backgroundSettings });
});

// ---------- 10. AI CHAT ----------
app.post('/api/chat', (req, res) => {
  const { message } = req.body || {};
  const q = String(message || '').toLowerCase();

  // ከ training data መፈለግ
  const matched = trainingData.find(item => {
    const p = String(item.prompt || '').toLowerCase();
    return p && (q.includes(p) || p.includes(q));
  });

  if (matched) {
    if (matched.interveneActive && matched.interveneResponse) {
      return res.json({
        reply: `[ጣልቃ ገብ መልስ] ${matched.interveneResponse}`,
        imageUrl: matched.imageUrl || null,
        videoUrl: matched.videoUrl || null
      });
    }
    return res.json({
      reply: matched.response,
      imageUrl: matched.imageUrl || null,
      videoUrl: matched.videoUrl || null
    });
  }

  // ነባሪ መልስ
  res.json({
    reply: `ጥያቄህ "${message}" ደርሶኛል። አድሚኑ ገና ለዚህ ጥያቄ መልስ አልሰጠም።`,
    imageUrl: null,
    videoUrl: null
  });
});

// ---------- START SERVER ----------
app.listen(PORT, HOST, () => {
  const os = require('os');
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
