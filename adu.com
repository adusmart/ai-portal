<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AI System - User Portal</title>
    <style>
        :root {
            --bg-body: #0b1120;
            --bg-form: #182234;
            --bg-input: #0f172a;
            --bg-frame: #020617;
            --border-color: #334155;
            --text-main: #f8fafc;
            --text-muted: #94a3b8;
        }

        * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
        body {
            background-color: var(--bg-body);
            color: var(--text-main);
            min-height: 100vh;
            display: flex;
            justify-content: center;
            align-items: center;
            padding: 0.75rem;
            background-size: cover;
            background-position: center;
            background-attachment: fixed;
            transition: background-color 0.25s ease;
        }
        .hidden { display: none !important; }

        /* Auth Board */
        .auth-card {
            width: 100%;
            max-width: 440px;
            background-color: var(--bg-form);
            border: 1px solid var(--border-color);
            border-radius: 1rem;
            overflow: hidden;
            box-shadow: 0 10px 25px rgba(0,0,0,0.45);
            background-size: cover;
            background-position: center;
            transition: background-color 0.25s ease;
        }
        .tabs { display: flex; background: rgba(15, 23, 42, 0.85); border-bottom: 1px solid var(--border-color); }
        .tab-btn { flex: 1; padding: 0.95rem; border: none; background: transparent; color: var(--text-muted); font-weight: 600; font-size: 0.95rem; cursor: pointer; }
        .tab-btn.active { color: #fff; background: rgba(30, 41, 59, 0.85); border-bottom: 2px solid #2563eb; }
        .form-body { padding: 1.35rem; }
        .form-group { margin-bottom: 0.85rem; display: flex; flex-direction: column; gap: 0.3rem; }
        .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; }
        label { font-size: 0.82rem; color: #cbd5e1; }
        input, select { padding: 0.65rem 0.8rem; border-radius: 0.5rem; border: 1px solid var(--border-color); background: rgba(15, 23, 42, 0.88); color: #f8fafc; outline: none; font-size: 0.9rem; }
        input:focus, select:focus { border-color: #2563eb; }
        .btn-primary { width: 100%; padding: 0.78rem; border: none; border-radius: 0.5rem; background: #2563eb; color: #fff; font-weight: 600; font-size: 0.95rem; cursor: pointer; margin-top: 0.4rem; }
        .btn-success { width: 100%; padding: 0.75rem; border: none; border-radius: 0.5rem; background: #16a34a; color: #fff; font-weight: 600; font-size: 0.9rem; cursor: pointer; margin-top: 0.4rem; }
        .msg-box { padding: 0.65rem; border-radius: 0.5rem; font-size: 0.84rem; margin-bottom: 0.85rem; text-align: center; }
        .msg-error { background: rgba(220,38,38,0.22); border: 1px solid #dc2626; color: #fca5a5; }
        .msg-info { background: rgba(37,99,235,0.22); border: 1px solid #2563eb; color: #93c5fd; }

        /* Main App */
        .app-container {
            width: 100%;
            max-width: 820px;
            height: 94vh;
            display: flex;
            flex-direction: column;
            background-color: var(--bg-form);
            border: 1px solid var(--border-color);
            border-radius: 0.85rem;
            overflow: hidden;
            background-size: cover;
            background-position: center;
            transition: background-color 0.25s ease;
        }
        .app-header { padding: 0.85rem 1.1rem; background: rgba(15, 23, 42, 0.88); border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
        .app-header h1 { font-size: 1rem; }
        .btn-logout { padding: 0.4rem 0.75rem; border: none; border-radius: 0.4rem; background: #dc2626; color: #fff; font-size: 0.8rem; cursor: pointer; }

        /* Admin Banner + Welcome Banner */
        .top-banners { padding: 0.75rem 1rem; background: rgba(15, 23, 42, 0.85); border-bottom: 1px solid var(--border-color); display: flex; flex-direction: column; gap: 0.6rem; }
        .admin-profile-bar { display: flex; align-items: center; gap: 0.75rem; background: rgba(30, 41, 59, 0.85); border: 1px solid var(--border-color); border-radius: 0.65rem; padding: 0.6rem 0.8rem; }
        .admin-avatar { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; border: 2px solid #22c55e; background: #334155; flex-shrink: 0; }
        .admin-meta { flex: 1; min-width: 0; }
        .admin-tag { font-size: 0.72rem; color: #4ade80; font-weight: 700; text-transform: uppercase; }
        .admin-bio { font-size: 0.85rem; color: #e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .welcome-banner { background: linear-gradient(135deg, rgba(37,99,235,0.25), rgba(22,163,74,0.22)); border: 1px solid #3b82f6; border-radius: 0.65rem; padding: 0.7rem 0.9rem; }
        .welcome-user-line { font-size: 0.98rem; font-weight: 700; color: #fff; }
        .welcome-center-line { font-size: 0.86rem; color: #bfdbfe; margin-top: 0.2rem; }

        /* Navigation */
        .nav-tabs { display: flex; background: rgba(15, 23, 42, 0.88); border-bottom: 1px solid var(--border-color); }
        .nav-btn { flex: 1; padding: 0.75rem; border: none; background: transparent; color: var(--text-muted); font-weight: 600; font-size: 0.88rem; cursor: pointer; }
        .nav-btn.active { color: #60a5fa; border-bottom: 2px solid #60a5fa; }
        .tab-panel { flex: 1; display: flex; flex-direction: column; overflow-y: auto; padding: 0.9rem; gap: 0.85rem; }

        .restricted-notice {
            padding: 1rem;
            border-radius: 0.65rem;
            background: rgba(217, 119, 6, 0.2);
            border: 1px solid #f59e0b;
            color: #fde68a;
            font-size: 0.9rem;
            text-align: center;
        }

        /* AI Chat */
        .chat-messages { flex: 1; display: flex; flex-direction: column; gap: 0.7rem; overflow-y: auto; padding-right: 0.2rem; }
        .message { max-width: 85%; padding: 0.7rem 0.95rem; border-radius: 0.75rem; font-size: 0.9rem; line-height: 1.45; display: flex; flex-direction: column; gap: 0.5rem; }
        .message.user { align-self: flex-end; background: #2563eb; color: #fff; }
        .message.bot { align-self: flex-start; background: rgba(51, 65, 85, 0.92); color: #f1f5f9; }
        .chat-media-img { max-width: 240px; border-radius: 0.5rem; border: 1px solid #475569; }
        .chat-media-vid { max-width: 260px; border-radius: 0.5rem; border: 1px solid #475569; }
        .chat-form { display: flex; gap: 0.5rem; }
        .chat-form input { flex: 1; }
        .chat-form button { padding: 0 1.2rem; border: none; border-radius: 0.5rem; background: #2563eb; color: #fff; font-weight: 600; cursor: pointer; }

        /* Photo & Video Editor */
        .editor-box { background: rgba(15, 23, 42, 0.85); border: 1px solid var(--border-color); border-radius: 0.75rem; padding: 0.85rem; display: flex; flex-direction: column; gap: 0.7rem; }
        .controls-grid { display: grid; grid-template-columns: 1fr; gap: 0.55rem; }
        .slider-row { display: grid; grid-template-columns: 95px 1fr 50px; align-items: center; gap: 0.5rem; font-size: 0.83rem; }
        .frame-stage {
            position: relative;
            width: 100%;
            max-width: 420px;
            height: 320px;
            margin: 0 auto;
            background-color: var(--bg-frame);
            border: 2px dashed #475569;
            border-radius: 0.75rem;
            overflow: hidden;
            display: flex;
            justify-content: center;
            align-items: center;
            background-size: cover;
            background-position: center;
        }
        .frame-stage.tpl-gold { border: 6px solid #eab308; box-shadow: inset 0 0 18px rgba(234,179,8,0.35); }
        .frame-stage.tpl-neon { border: 6px solid #22d3ee; box-shadow: inset 0 0 18px rgba(34,211,238,0.35); }
        .frame-stage.tpl-circle { border-radius: 50%; width: 300px; height: 300px; border: 5px solid #3b82f6; }
        .overlay-badge { position: absolute; font-weight: 700; pointer-events: none; text-shadow: 0 2px 6px rgba(0,0,0,0.85); }
        .overlay-top { top: 10px; left: 50%; transform: translateX(-50%); font-size: 1rem; color: #fde047; }
        .overlay-emoji { bottom: 12px; right: 14px; font-size: 1.8rem; }
        canvas { max-width: 100%; max-height: 100%; object-fit: contain; }
        .video-wrap {
            position: relative;
            width: 100%;
            max-width: 440px;
            height: 280px;
            margin: 0 auto;
            background-color: var(--bg-frame);
            border: 2px dashed #475569;
            border-radius: 0.75rem;
            overflow: hidden;
            display: flex;
            justify-content: center;
            align-items: center;
            background-size: cover;
            background-position: center;
        }
        .video-wrap.v-tpl-cinema { border: 6px solid #f43f5e; }
        .video-wrap.v-tpl-studio { border: 6px solid #10b981; }
        video { width: 100%; height: 100%; object-fit: contain; }
    </style>
</head>
<body>

    <!-- AUTH BOARD -->
    <div id="auth-board" class="auth-card">
        <div class="tabs">
            <button id="tab-login" class="tab-btn active" type="button">Login</button>
            <button id="tab-signup" class="tab-btn" type="button">Sign Up</button>
        </div>

        <div class="form-body">
            <div id="auth-msg" class="msg-box hidden"></div>

            <!-- LOGIN FORM -->
            <form id="login-form">
                <div class="form-group">
                    <label>First Name</label>
                    <input type="text" id="login-fname" placeholder="Enter first name" required />
                </div>
                <div class="form-group">
                    <label>Email</label>
                    <input type="email" id="login-email" placeholder="example@gmail.com" required />
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input type="password" id="login-password" placeholder="Enter password" required />
                </div>
                <button type="submit" class="btn-primary">Login & Send Code</button>
            </form>

            <!-- SIGN UP FORM -->
            <form id="signup-form" class="hidden">
                <div class="row-2">
                    <div class="form-group">
                        <label>First Name</label>
                        <input type="text" id="signup-fname" placeholder="First name" required />
                    </div>
                    <div class="form-group">
                        <label>Last Name</label>
                        <input type="text" id="signup-lname" placeholder="Father's name" required />
                    </div>
                </div>
                <div class="form-group">
                    <label>Phone Number</label>
                    <input type="tel" id="signup-phone" placeholder="09xxxxxxxx" required />
                </div>
                <div class="form-group">
                    <label>Email</label>
                    <input type="email" id="signup-email" placeholder="example@gmail.com" required />
                </div>
                <div class="row-2">
                    <div class="form-group">
                        <label>Password</label>
                        <input type="password" id="signup-password" placeholder="Password" required />
                    </div>
                    <div class="form-group">
                        <label>Confirm Password</label>
                        <input type="password" id="signup-confirm" placeholder="Confirm" required />
                    </div>
                </div>
                <button type="submit" class="btn-primary">Create Account & Verify</button>
            </form>

            <!-- EMAIL VERIFICATION STEP -->
            <form id="verify-form" class="hidden">
                <p style="font-size: 0.88rem; color: #cbd5e1; margin-bottom: 0.85rem;">
                    Verification code sent to <strong id="verify-email-label"></strong>. Enter the 6-digit code:
                </p>
                <div class="form-group">
                    <label>Verification Code</label>
                    <input type="text" id="otp-input" maxlength="6" placeholder="e.g. 482910" required />
                </div>
                <button type="submit" class="btn-success">Verify Email & Enter</button>
                <button type="button" id="btn-back-auth" class="tab-btn" style="width:100%; margin-top:0.35rem;">Back</button>
            </form>
        </div>
    </div>

    <!-- MAIN APP WORKSPACE -->
    <div id="main-app" class="app-container hidden">
        <header class="app-header">
            <h1>AI Training & Management</h1>
            <button id="btn-logout" class="btn-logout" type="button">Logout</button>
        </header>

        <!-- TOP ADMIN PROFILE & WELCOME BANNER -->
        <div class="top-banners">
            <div class="admin-profile-bar">
                <img id="admin-profile-img" class="admin-avatar" alt="Admin Profile" src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='%232563eb'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='28' font-family='sans-serif'>AI</text></svg>" />
                <div class="admin-meta">
                    <div class="admin-tag">Admin Profile Update</div>
                    <div id="admin-profile-text" class="admin-bio">ወደ አዱኛው የሶስተኛ ዓመት የ AI ማሰልጠኛ ማዕከል እንኳን በደህና መጡ</div>
                </div>
            </div>

            <div class="welcome-banner">
                <div id="welcome-full-name" class="welcome-user-line">እንኳን በደህና መጡ!</div>
                <div class="welcome-center-line"></div>
            </div>
        </div>

        <nav class="nav-tabs">
            <button class="nav-btn active" data-panel="panel-chat" type="button">AI Chat</button>
            <button class="nav-btn" data-panel="panel-photo" type="button">Photo Editor</button>
            <button class="nav-btn" data-panel="panel-video" type="button">Video Editor</button>
        </nav>

        <!-- PANEL 1: AI CHAT -->
        <section id="panel-chat" class="tab-panel">
            <div id="chat-restricted-msg" class="restricted-notice hidden">
                AI Chat is currently paused/restricted by the Admin.
            </div>
            <div id="chat-messages" class="chat-messages">
                <div class="message bot">
                    <span>ሰላም!መጠየቅ የሚፈልጉትን ያስቀምጡ!</span>
                </div>
            </div>
            <form id="chat-form" class="chat-form">
                <input type="text" id="chat-input" placeholder="ጥያቄ ይጻፉ ወይም ፎቶ/ቪዲዮ ይጠይቁ..." required />
                <button type="submit">Send</button>
            </form>
        </section>

        <!-- PANEL 2: PHOTO EDITOR -->
        <section id="panel-photo" class="tab-panel hidden">
            <div id="photo-restricted-msg" class="restricted-notice hidden">
                Photo Editor is currently paused/restricted by the Admin.
            </div>
            <div id="photo-editor-box" class="editor-box">
                <div class="controls-grid">
                    <input type="file" id="photo-upload" accept="image/*" />
                    <div class="row-2">
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Template / Frame</label>
                            <select id="photo-template">
                                <option value="none">Standard Frame</option>
                                <option value="tpl-gold">Gold Template</option>
                                <option value="tpl-neon">Neon Cyan Template</option>
                                <option value="tpl-circle">Circle Avatar Frame</option>
                            </select>
                        </div>
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Emoji Sticker</label>
                            <select id="photo-emoji">
                                <option value="">None</option>
                                <option value="🤖">🤖 AI Bot</option>
                                <option value="⭐">⭐ Star</option>
                                <option value="🔥">🔥 Fire</option>
                                <option value="🎉">🎉 Celebrate</option>
                            </select>
                        </div>
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                        <label>Caption Text</label>
                        <input type="text" id="photo-text" placeholder="Add text on photo..." />
                    </div>
                    <div class="slider-row">
                        <label>Photo Size</label>
                        <input type="range" id="photo-scale" min="40" max="150" value="100" />
                        <span id="val-scale">100%</span>
                    </div>
                    <div class="slider-row">
                        <label>Brightness</label>
                        <input type="range" id="photo-brightness" min="50" max="150" value="100" />
                        <span id="val-brightness">100%</span>
                    </div>
                    <div class="slider-row">
                        <label>Contrast</label>
                        <input type="range" id="photo-contrast" min="50" max="150" value="100" />
                        <span id="val-contrast">100%</span>
                    </div>
                    <div class="slider-row">
                        <label>Grayscale</label>
                        <input type="range" id="photo-gray" min="0" max="100" value="0" />
                        <span id="val-gray">0%</span>
                    </div>
                    <button id="btn-download-photo" class="btn-success" type="button">Download Edited Photo</button>
                </div>

                <div id="photo-frame-stage" class="frame-stage">
                    <canvas id="photo-canvas"></canvas>
                    <div id="photo-text-overlay" class="overlay-badge overlay-top"></div>
                    <div id="photo-emoji-overlay" class="overlay-badge overlay-emoji"></div>
                </div>
            </div>
        </section>

        <!-- PANEL 3: VIDEO EDITOR -->
        <section id="panel-video" class="tab-panel hidden">
            <div id="video-restricted-msg" class="restricted-notice hidden">
                Video Editor is currently paused/restricted by the Admin.
            </div>
            <div id="video-editor-box" class="editor-box">
                <div class="controls-grid">
                    <input type="file" id="video-upload" accept="video/*" />
                    <div class="row-2">
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Video Template</label>
                            <select id="video-template">
                                <option value="">Default Frame</option>
                                <option value="v-tpl-cinema">Cinema Red Border</option>
                                <option value="v-tpl-studio">Studio Green Border</option>
                            </select>
                        </div>
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Effect Preset</label>
                            <select id="video-effect">
                                <option value="normal">Normal</option>
                                <option value="vivid">Vivid / Saturated</option>
                                <option value="bw">Black & White</option>
                                <option value="warm">Warm Tone</option>
                            </select>
                        </div>
                    </div>
                    <div class="row-2">
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Video Text</label>
                            <input type="text" id="video-text" placeholder="Title or caption..." />
                        </div>
                        <div class="form-group" style="margin-bottom:0;">
                            <label>Emoji</label>
                            <select id="video-emoji">
                                <option value="">None</option>
                                <option value="🎬">🎬 Cinema</option>
                                <option value="✨">✨ Sparkles</option>
                                <option value="🚀">🚀 Boost</option>
                            </select>
                        </div>
                    </div>
                    <div class="slider-row">
                        <label>Speed</label>
                        <input type="range" id="video-speed" min="0.5" max="2" step="0.25" value="1" />
                        <span id="val-speed">1x</span>
                    </div>
                    <div class="slider-row">
                        <label>Brightness</label>
                        <input type="range" id="video-brightness" min="50" max="150" value="100" />
                        <span id="val-vbright">100%</span>
                    </div>
                </div>

                <div id="video-frame-wrap" class="video-wrap">
                    <video id="video-player" controls></video>
                    <div id="video-text-overlay" class="overlay-badge overlay-top"></div>
                    <div id="video-emoji-overlay" class="overlay-badge overlay-emoji"></div>
                </div>
            </div>
        </section>
    </div>

    <script>
        const tabLogin = document.getElementById('tab-login');
        const tabSignup = document.getElementById('tab-signup');
        const loginForm = document.getElementById('login-form');
        const signupForm = document.getElementById('signup-form');
        const verifyForm = document.getElementById('verify-form');
        const authMsg = document.getElementById('auth-msg');
        const authBoard = document.getElementById('auth-board');
        const mainApp = document.getElementById('main-app');
        const verifyEmailLabel = document.getElementById('verify-email-label');
        const welcomeFullName = document.getElementById('welcome-full-name');

        const photoCanvas = document.getElementById('photo-canvas');
        const pCtx = photoCanvas.getContext('2d');
        const uploadedImg = new Image();
        const scaleSlider = document.getElementById('photo-scale');
        const brightSlider = document.getElementById('photo-brightness');
        const contrastSlider = document.getElementById('photo-contrast');
        const graySlider = document.getElementById('photo-gray');
        const photoTemplate = document.getElementById('photo-template');
        const photoEmoji = document.getElementById('photo-emoji');
        const photoText = document.getElementById('photo-text');
        const frameStage = document.getElementById('photo-frame-stage');

        const videoPlayer = document.getElementById('video-player');
        const vSpeed = document.getElementById('video-speed');
        const vBright = document.getElementById('video-brightness');
        const vTemplate = document.getElementById('video-template');
        const vEffect = document.getElementById('video-effect');
        const vText = document.getElementById('video-text');
        const vEmoji = document.getElementById('video-emoji');
        const vWrap = document.getElementById('video-frame-wrap');

        let pendingUser = null;
        let currentOTP = '';

        function showMsg(text, type = 'info') {
            authMsg.textContent = text;
            authMsg.className = `msg-box ${type === 'error' ? 'msg-error' : 'msg-info'}`;
            authMsg.classList.remove('hidden');
        }
        function clearMsg() { authMsg.classList.add('hidden'); }

        // 1. APPLY ADMIN BACKGROUNDS (Body, Form, Frame)
        function setElementBg(el, color, imageSrc) {
            if (!el) return;
            el.style.backgroundColor = color;
            if (imageSrc) {
                const safe = imageSrc.replace(/"/g, '');
                el.style.backgroundImage = `url("${safe}")`;
                el.style.backgroundSize = 'cover';
                el.style.backgroundPosition = 'center';
            } else {
                el.style.backgroundImage = 'none';
            }
        }

        async function applyAdminBackgrounds() {
            let s = null;
            try {
                const res = await fetch('/api/backgrounds');
                if (res.ok) s = await res.json();
            } catch {}

            if (!s) {
                const rawBg = localStorage.getItem('shared_bg_settings');
                if (rawBg) s = JSON.parse(rawBg);
            }
            if (!s) {
                const rawTheme = localStorage.getItem('shared_theme_settings');
                if (rawTheme) {
                    const t = JSON.parse(rawTheme);
                    s = {
                        bodyColor: t.bodyBg || '#0b1120',
                        formColor: t.formBg || '#182234',
                        frameColor: t.frameBg || '#020617',
                        frameImage: t.frameBgImage || ''
                    };
                }
            }
            if (!s) return;

            const bodyColor = s.bodyColor || '#0b1120';
            const bodyImage = s.bodyImage || '';
            const formColor = s.formColor || '#182234';
            const formImage = s.formImage || '';
            const frameColor = s.frameColor || '#020617';
            const frameImage = s.frameImage || s.frameBgImage || '';

            document.documentElement.style.setProperty('--bg-body', bodyColor);
            document.documentElement.style.setProperty('--bg-form', formColor);
            document.documentElement.style.setProperty('--bg-frame', frameColor);

            setElementBg(document.body, bodyColor, bodyImage);
            document.querySelectorAll('.auth-card, .app-container').forEach((card) => {
                setElementBg(card, formColor, formImage);
            });
            [frameStage, vWrap].forEach((frame) => {
                setElementBg(frame, frameColor, frameImage);
            });
        }

        // 2. CHECK USER BLOCK / REVOKE STATUS
        async function getUserAccessStatus(email) {
            const cleanEmail = String(email || '').trim().toLowerCase();
            if (!cleanEmail) return 'active';
            try {
                const res = await fetch('/api/users');
                if (res.ok) {
                    const users = await res.json();
                    const found = Array.isArray(users) && users.find((u) => String(u.email || '').toLowerCase() === cleanEmail);
                    if (found && found.status) return found.status;
                }
            } catch {}

            const map = JSON.parse(localStorage.getItem('shared_user_access') || '{}');
            return map[cleanEmail] || 'active';
        }

        // 3. APPLY MODULE CONTROLS (Chat, Photo, Video)
        async function applyModuleControls() {
            let controls = { chat: 'allowed', photo: 'allowed', video: 'allowed' };
            try {
                const res = await fetch('/api/module-controls');
                if (res.ok) controls = { ...controls, ...(await res.json()) };
            } catch {
                const saved = localStorage.getItem('shared_module_controls');
                if (saved) controls = { ...controls, ...JSON.parse(saved) };
            }

            const chatRestricted = controls.chat === 'paused';
            document.getElementById('chat-restricted-msg').classList.toggle('hidden', !chatRestricted);
            document.getElementById('chat-form').classList.toggle('hidden', chatRestricted);

            const photoRestricted = controls.photo === 'paused';
            document.getElementById('photo-restricted-msg').classList.toggle('hidden', !photoRestricted);
            document.getElementById('photo-editor-box').classList.toggle('hidden', photoRestricted);

            const videoRestricted = controls.video === 'paused';
            document.getElementById('video-restricted-msg').classList.toggle('hidden', !videoRestricted);
            document.getElementById('video-editor-box').classList.toggle('hidden', videoRestricted);
        }

        // 4. LOG USER ACTIVITY FOR ADMIN LIVE PREVIEW
        async function logUserActivity(moduleName, detail, extra = {}) {
            const actorName = pendingUser
                ? `${pendingUser.firstName || ''} ${pendingUser.lastName || ''}`.trim() || pendingUser.email
                : 'User';
            const entry = {
                id: Date.now(),
                user: actorName,
                module: moduleName,
                detail,
                time: new Date().toLocaleTimeString(),
                ...extra
            };

            const logs = JSON.parse(localStorage.getItem('shared_user_activities') || '[]');
            logs.push(entry);
            localStorage.setItem('shared_user_activities', JSON.stringify(logs.slice(-50)));

            try {
                await fetch('/api/user-activities', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(entry)
                });
            } catch {}
        }

        tabLogin.addEventListener('click', () => {
            tabLogin.classList.add('active'); tabSignup.classList.remove('active');
            loginForm.classList.remove('hidden'); signupForm.classList.add('hidden'); verifyForm.classList.add('hidden');
            clearMsg();
        });
        tabSignup.addEventListener('click', () => {
            tabSignup.classList.add('active'); tabLogin.classList.remove('active');
            signupForm.classList.remove('hidden'); loginForm.classList.add('hidden'); verifyForm.classList.add('hidden');
            clearMsg();
        });
        document.getElementById('btn-back-auth').addEventListener('click', () => {
            verifyForm.classList.add('hidden');
            loginForm.classList.remove('hidden');
            clearMsg();
        });

        async function loadAdminProfile() {
            const imgEl = document.getElementById('admin-profile-img');
            const textEl = document.getElementById('admin-profile-text');
            try {
                const res = await fetch('/api/admin-profile');
                if (!res.ok) throw new Error('No backend profile');
                const data = await res.json();
                if (data.photoUrl) imgEl.src = data.photoUrl;
                if (data.bio || data.name) {
                    textEl.textContent = data.name ? `${data.name}: ${data.bio || ''}` : data.bio;
                }
                localStorage.setItem('shared_admin_profile', JSON.stringify(data));
            } catch {
                const cached = localStorage.getItem('shared_admin_profile');
                if (cached) {
                    const data = JSON.parse(cached);
                    if (data.photoUrl) imgEl.src = data.photoUrl;
                    if (data.bio || data.name) {
                        textEl.textContent = data.name ? `${data.name}: ${data.bio || ''}` : data.bio;
                    }
                }
            }
        }

        async function triggerEmailOTP(userObj) {
            const status = await getUserAccessStatus(userObj.email);
            if (status === 'revoked') {
                return showMsg('Access Revoked! Your account access has been revoked by the Admin.', 'error');
            }
            if (status === 'blocked') {
                return showMsg('Account Blocked! Please contact the Admin to unblock your account.', 'error');
            }

            pendingUser = userObj;
            verifyEmailLabel.textContent = userObj.email;
            loginForm.classList.add('hidden');
            signupForm.classList.add('hidden');
            verifyForm.classList.remove('hidden');

            try {
                const res = await fetch('/api/send-otp', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: userObj.email, name: userObj.firstName })
                });
                if (!res.ok) throw new Error('No backend');
                currentOTP = 'SERVER';
                showMsg('Verification code sent to your Gmail!', 'info');
            } catch {
                currentOTP = String(Math.floor(100000 + Math.random() * 900000));
                showMsg(`Demo Mode OTP: ${currentOTP}`, 'info');
            }
        }

        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearMsg();
            const firstName = document.getElementById('signup-fname').value.trim();
            const lastName = document.getElementById('signup-lname').value.trim();
            const phone = document.getElementById('signup-phone').value.trim();
            const email = document.getElementById('signup-email').value.trim();
            const password = document.getElementById('signup-password').value;
            const confirm = document.getElementById('signup-confirm').value;

            if (password !== confirm) return showMsg('Passwords do not match!', 'error');

            localStorage.setItem('user_' + email, JSON.stringify({ firstName, lastName, phone, email, password }));
            await triggerEmailOTP({ firstName, lastName, phone, email });
        });

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearMsg();
            const firstName = document.getElementById('login-fname').value.trim();
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;

            const saved = localStorage.getItem('user_' + email);
            let lastName = '';
            if (saved) {
                const u = JSON.parse(saved);
                if (u.password !== password) return showMsg('Wrong password!', 'error');
                lastName = u.lastName || '';
            }
            await triggerEmailOTP({ firstName, lastName, email });
        });

        verifyForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const code = document.getElementById('otp-input').value.trim();

            if (currentOTP === 'SERVER') {
                const res = await fetch('/api/verify-otp', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: pendingUser.email, code })
                });
                if (!res.ok) return showMsg('Invalid verification code!', 'error');
            } else if (code !== currentOTP) {
                return showMsg('Invalid code! Check the demo code shown above.', 'error');
            }

            const fullName = `${pendingUser.firstName} ${pendingUser.lastName || ''}`.trim();
            welcomeFullName.textContent = `እንኳን በደህና መጡ ${fullName}!`;
            await applyAdminBackgrounds();
            await loadAdminProfile();
            await applyModuleControls();
            await logUserActivity('Login', `Logged in (${pendingUser.email})`);

            authBoard.classList.add('hidden');
            mainApp.classList.remove('hidden');
        });

        document.getElementById('btn-logout').addEventListener('click', () => {
            mainApp.classList.add('hidden');
            authBoard.classList.remove('hidden');
            verifyForm.classList.add('hidden');
            loginForm.classList.remove('hidden');
            clearMsg();
        });

        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                await applyModuleControls();
                document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
                btn.classList.add('active');
                document.getElementById(btn.dataset.panel).classList.remove('hidden');
            });
        });

        // AI Chat (Checks Admin Intervene Response + Training Data)
        const chatForm = document.getElementById('chat-form');
        const chatInput = document.getElementById('chat-input');
        const chatMessages = document.getElementById('chat-messages');

        const sampleAiImage = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='180'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%25' stop-color='%232563eb'/><stop offset='100%25' stop-color='%2316a34a'/></linearGradient></defs><rect width='320' height='180' fill='url(%23g)'/><text x='50%25' y='45%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='20' font-family='sans-serif'>AI Generated Image</text><text x='50%25' y='65%25' dominant-baseline='middle' text-anchor='middle' fill='%23e2e8f0' font-size='13' font-family='sans-serif'>3rd Year AI Training Center</text></svg>";
        const sampleAiVideo = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";

        function addBotBubble({ text, imageUrl, videoUrl }) {
            const div = document.createElement('div');
            div.className = 'message bot';
            if (text) {
                const span = document.createElement('span');
                span.textContent = text;
                div.appendChild(span);
            }
            if (imageUrl) {
                const img = document.createElement('img');
                img.src = imageUrl;
                img.className = 'chat-media-img';
                img.alt = 'AI Generated Image';
                div.appendChild(img);
            }
            if (videoUrl) {
                const vid = document.createElement('video');
                vid.src = videoUrl;
                vid.controls = true;
                vid.className = 'chat-media-vid';
                div.appendChild(vid);
            }
            chatMessages.appendChild(div);
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }

        function findTrainedMatch(query) {
            const q = query.toLowerCase();
            let dataset = [];
            try {
                dataset = JSON.parse(localStorage.getItem('shared_training_data') || '[]');
            } catch {}
            return dataset.find((item) => {
                const p = String(item.prompt || '').toLowerCase();
                return p && (q.includes(p) || p.includes(q));
            });
        }

        chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await applyModuleControls();
            if (document.getElementById('chat-form').classList.contains('hidden')) return;

            const text = chatInput.value.trim();
            if (!text) return;

            const uDiv = document.createElement('div');
            uDiv.className = 'message user';
            uDiv.textContent = text;
            chatMessages.appendChild(uDiv);
            chatInput.value = '';
            chatMessages.scrollTop = chatMessages.scrollHeight;

            await logUserActivity('AI Chat', `Asked: ${text}`);

            const matched = findTrainedMatch(text);
            if (matched) {
                const replyText = (matched.interveneActive && matched.interveneResponse)
                    ? `[ጣልቃ ገብ መልስ] ${matched.interveneResponse}`
                    : matched.response;
                addBotBubble({
                    text: replyText,
                    imageUrl: matched.imageUrl || null,
                    videoUrl: matched.videoUrl || null
                });
                return;
            }

            try {
                const res = await fetch('/api/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: text })
                });
                if (!res.ok) throw new Error('No backend');
                const data = await res.json();
                addBotBubble({
                    text: data.reply || 'መልስ ተገኝቷል።',
                    imageUrl: data.imageUrl || null,
                    videoUrl: data.videoUrl || null
                });
            } catch {
                const lower = text.toLowerCase();
                if (lower.includes('ፎቶ') || lower.includes('photo') || lower.includes('image')) {
                    addBotBubble({
                        text: `ለ "${text}" የተዘጋጀ የ AI ፎቶ፦`,
                        imageUrl: sampleAiImage
                    });
                } else if (lower.includes('ቪዲዮ') || lower.includes('video')) {
                    addBotBubble({
                        text: `ለ "${text}" የተዘጋጀ የ AI ቪዲዮ፦`,
                        videoUrl: sampleAiVideo
                    });
                } else {
                    addBotBubble({
                        text: `ጥያቄህ "${text}" ደርሶኛል። ለማንኛውም ጥያቄ፣ ፎቶ ወይም ቪዲዮ ከ Node.js ሰርቨር (/api/chat) ጋር ሲገናኝ ሙሉ ምላሽ ይሰጣል።`
                    });
                }
            }
        });

        // Photo Editor
        function renderPhoto() {
            document.getElementById('val-scale').textContent = scaleSlider.value + '%';
            document.getElementById('val-brightness').textContent = brightSlider.value + '%';
            document.getElementById('val-contrast').textContent = contrastSlider.value + '%';
            document.getElementById('val-gray').textContent = graySlider.value + '%';

            frameStage.className = 'frame-stage';
            if (photoTemplate.value !== 'none') frameStage.classList.add(photoTemplate.value);

            document.getElementById('photo-text-overlay').textContent = photoText.value;
            document.getElementById('photo-emoji-overlay').textContent = photoEmoji.value;

            if (!uploadedImg.src) return;

            const maxW = 360;
            const maxH = 270;
            const ratio = Math.min(maxW / uploadedImg.width, maxH / uploadedImg.height, 1);
            const scaleFactor = Number(scaleSlider.value) / 100;

            photoCanvas.width = maxW;
            photoCanvas.height = maxH;
            pCtx.clearRect(0, 0, photoCanvas.width, photoCanvas.height);

            const drawW = uploadedImg.width * ratio * scaleFactor;
            const drawH = uploadedImg.height * ratio * scaleFactor;
            const drawX = (photoCanvas.width - drawW) / 2;
            const drawY = (photoCanvas.height - drawH) / 2;

            pCtx.save();
            pCtx.filter = `brightness(${brightSlider.value}%) contrast(${contrastSlider.value}%) grayscale(${graySlider.value}%)`;
            pCtx.drawImage(uploadedImg, drawX, drawY, drawW, drawH);
            pCtx.restore();

            if (photoText.value.trim()) {
                pCtx.font = 'bold 18px sans-serif';
                pCtx.fillStyle = '#fde047';
                pCtx.textAlign = 'center';
                pCtx.fillText(photoText.value.trim(), photoCanvas.width / 2, 26);
            }
            if (photoEmoji.value) {
                pCtx.font = '28px sans-serif';
                pCtx.textAlign = 'right';
                pCtx.fillText(photoEmoji.value, photoCanvas.width - 14, photoCanvas.height - 14);
            }
        }

        document.getElementById('photo-upload').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = async () => {
                    uploadedImg.onload = () => {
                        renderPhoto();
                    };
                    uploadedImg.src = reader.result;
                    await logUserActivity('Photo Editor', `Uploaded photo: ${file.name}`, {
                        previewImage: reader.result
                    });
                };
                reader.readAsDataURL(file);
            }
        });
        [scaleSlider, brightSlider, contrastSlider, graySlider, photoTemplate, photoEmoji, photoText].forEach(el => {
            el.addEventListener('input', renderPhoto);
            el.addEventListener('change', renderPhoto);
        });
        document.getElementById('btn-download-photo').addEventListener('click', async () => {
            if (!uploadedImg.src) return;
            const dataUrl = photoCanvas.toDataURL('image/png');
            const a = document.createElement('a');
            a.download = 'edited-photo.png';
            a.href = dataUrl;
            a.click();
            await logUserActivity('Photo Editor', 'Downloaded edited photo', { previewImage: dataUrl });
        });

        // Video Editor
        function applyVideoSettings() {
            videoPlayer.playbackRate = Number(vSpeed.value);
            document.getElementById('val-speed').textContent = vSpeed.value + 'x';
            document.getElementById('val-vbright').textContent = vBright.value + '%';

            vWrap.className = 'video-wrap';
            if (vTemplate.value) vWrap.classList.add(vTemplate.value);

            document.getElementById('video-text-overlay').textContent = vText.value;
            document.getElementById('video-emoji-overlay').textContent = vEmoji.value;

            let extraFilter = '';
            if (vEffect.value === 'vivid') extraFilter = ' saturate(170%) contrast(115%)';
            if (vEffect.value === 'bw') extraFilter = ' grayscale(100%)';
            if (vEffect.value === 'warm') extraFilter = ' sepia(35%)';

            videoPlayer.style.filter = `brightness(${vBright.value}%)${extraFilter}`;
        }

        document.getElementById('video-upload').addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                const url = URL.createObjectURL(file);
                videoPlayer.src = url;
                applyVideoSettings();
                await logUserActivity('Video Editor', `Loaded video: ${file.name}`, { previewVideo: url });
            }
        });
        [vSpeed, vBright, vTemplate, vEffect, vText, vEmoji].forEach(el => {
            el.addEventListener('input', applyVideoSettings);
            el.addEventListener('change', applyVideoSettings);
        });

        applyAdminBackgrounds();
    </script>
</body>
</html>
