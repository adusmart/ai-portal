const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(__dirname));

// ---------- FILE DATABASE ----------
const DB_FILE = path.join(__dirname, 'data.json');

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    }
  } catch (e) { console.error('DB load error:', e.message); }
  return {
    users: [],
    userAccess: {},
    moduleControls: { chat: 'allowed', photo: 'allowed', video: 'allowed' },
    adminProfile: {
      name: 'Admin',
      bio: 'ወደ አዱኛው የሶስተኛ ዓመት የ AI ማሰልጠኛ ማዕከል እንኳን በደህና መጡ',
      photoUrl: ''
    },
    trainingData: [],
    userActivities: [],
    backgrounds: {
      bodyColor: '#0b1120', bodyImage: '',
      formColor: '#182234', formImage: '',
      frameColor: '#020617', frameImage: ''
    }
  };
}

let db = loadDB();

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db), 'utf8');
  } catch (e) { console.error('DB save error:', e.message); }
}

// ---------- GMAIL SMTP ----------
const GMAIL_USER = process.env.GMAIL_USER || 'your-email@gmail.com';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || 'your-16-char-app-password';

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD }
});

transporter.verify((error) => {
  if (error) console.error('❌ Gmail SMTP:', error.message);
  else console.log('✅ Gmail SMTP ዝግጁ ነው።');
});

// ---------- OTP ----------
let otpStore = {};

// ---------- ROUTES ----------
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'adu.com')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

// OTP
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
      html: `<div style="font-family: sans-serif; max-width: 480px; margin: auto; padding: 24px; background: #0b1120; color: #f8fafc; border-radius: 12px;">
        <h2 style="color: #60a5fa;">AI Training & Management</h2>
        <p>ሰላም ${name || 'ተጠቃሚ'}፣</p>
        <p>የማረጋገጫ ኮድዎ፦</p>
        <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #4ade80; background: #020617; padding: 18px; text-align: center; border-radius: 8px; border: 1px solid #334155;">${otp}</div>
        <p style="margin-top: 18px; color: #94a3b8; font-size: 14px;">ኮዱ ለ10 ደቂቃ ይሰራል።</p>
      </div>`
    });
    res.json({ success: true });
  } catch (err) {
    console.error('OTP error:', err.message);
    res.status(500).json({ error: 'ኢሜይል መላክ አልተሳካም: ' + err.message });
  }
});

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

// USERS
app.get('/api/users', (req, res) => {
  const result = db.users.map(u => ({
    ...u,
    status: db.userAccess[u.email.toLowerCase()] || u.status || 'active'
  }));
  res.json(result);
});

app.post('/api/users/access', (req, res) => {
  const { email, status } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email ያስፈልጋል' });
  db.userAccess[String(email).trim().toLowerCase()] = status || 'active';
  saveDB();
  res.json({ success: true });
});

app.post('/api/signup', (req, res) => {
  const { firstName, lastName, phone, email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email እና password ያስፈልጋሉ' });
  const cleanEmail = String(email).trim().toLowerCase();
  if (db.users.find(u => u.email.toLowerCase() === cleanEmail)) {
    return res.status(409).json({ error: 'ይህ email አስቀድሞ ተመዝግቧል' });
  }
  db.users.push({ firstName: firstName || '', lastName: lastName || '', phone: phone || '', email: cleanEmail, password, status: 'active', createdAt: Date.now() });
  saveDB();
  res.json({ success: true });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = db.users.find(u => u.email.toLowerCase() === cleanEmail);
  if (!user || user.password !== password) return res.status(401).json({ error: 'የተሳሳተ email ወይም password' });
  res.json({ success: true, user: { firstName: user.firstName, lastName: user.lastName, email: user.email } });
});

// MODULE CONTROLS
app.get('/api/module-controls', (req, res) => res.json(db.moduleControls));
app.post('/api/module-controls', (req, res) => {
  db.moduleControls = { ...db.moduleControls, ...(req.body || {}) };
  saveDB();
  res.json({ success: true, ...db.moduleControls });
});

// ADMIN PROFILE
app.get('/api/admin-profile', (req, res) => res.json(db.adminProfile));
app.post('/api/admin-profile', (req, res) => {
  db.adminProfile = { ...db.adminProfile, ...(req.body || {}) };
  saveDB();
  res.json({ success: true, ...db.adminProfile });
});

// TRAINING
app.get('/api/training', (req, res) => res.json(db.trainingData));
app.post('/api/training', (req, res) => {
  const entry = { id: Date.now(), ...(req.body || {}) };
  db.trainingData.push(entry);
  saveDB();
  res.json({ success: true, entry });
});
app.patch('/api/training/:id/intervene', (req, res) => {
  const item = db.trainingData.find(t => String(t.id) === String(req.params.id));
  if (!item) return res.status(404).json({ error: 'አልተገኘም' });
  item.interveneActive = !item.interveneActive;
  saveDB();
  res.json({ success: true, item });
});
app.delete('/api/training/:id', (req, res) => {
  db.trainingData = db.trainingData.filter(t => String(t.id) !== String(req.params.id));
  saveDB();
  res.json({ success: true });
});

// ACTIVITIES
app.get('/api/user-activities', (req, res) => res.json(db.userActivities.slice(-100)));
app.post('/api/user-activities', (req, res) => {
  const entry = { id: Date.now(), ...(req.body || {}) };
  db.userActivities.push(entry);
  if (db.userActivities.length > 200) db.userActivities = db.userActivities.slice(-200);
  saveDB();
  res.json({ success: true });
});
app.delete('/api/user-activities', (req, res) => {
  db.userActivities = [];
  saveDB();
  res.json({ success: true });
});

// BACKGROUNDS
app.get('/api/backgrounds', (req, res) => res.json(db.backgrounds));
app.post('/api/backgrounds', (req, res) => {
  db.backgrounds = { ...db.backgrounds, ...(req.body || {}) };
  saveDB();
  res.json({ success: true, ...db.backgrounds });
});

// CHAT
app.post('/api/chat', (req, res) => {
  const { message } = req.body || {};
  const q = String(message || '').toLowerCase();
  const matched = db.trainingData.find(item => {
    const p = String(item.prompt || '').toLowerCase();
    return p && (q.includes(p) || p.includes(q));
  });
  if (matched) {
    if (matched.interveneActive && matched.interveneResponse) {
      return res.json({ reply: `[ጣልቃ ገብ መልስ] ${matched.interveneResponse}`, imageUrl: matched.imageUrl || null, videoUrl: matched.videoUrl || null });
    }
    return res.json({ reply: matched.response, imageUrl: matched.imageUrl || null, videoUrl: matched.videoUrl || null });
  }
  res.json({ reply: `ጥያቄህ "${message}" ደርሶኛል። አድሚኑ ገና ለዚህ ጥያቄ መልስ አልሰጠም።`, imageUrl: null, videoUrl: null });
});

app.listen(PORT, HOST, () => {
  console.log('✅ AI Portal Server ተጀምሯል!');
  console.log(`   http://localhost:${PORT}`);
});
