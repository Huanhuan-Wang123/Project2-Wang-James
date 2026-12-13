'use strict';
const demoCards = require('./demo-cards');
const {randomBytes, createHash, timingSafeEqual} = require('node:crypto');
const {hashPassword, verifyPassword, validPassword, usernamePattern, normalizeUsername} =
  require('./passwords');
const {posix} = require('node:path');
const COOKIE = 'flooring_session';
const HOURS = 8;
const hashToken = token => createHash('sha256').update(token).digest('hex');
function cookieToken(req) {
  const match =
    String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  const token = match ? match.slice(COOKIE.length + 1) : '';
  return /^[0-9a-f]{64}$/.test(token) ? token : null;
}
function sameToken(a, b) {
  return typeof a === 'string' && typeof b === 'string' && /^[0-9a-f]{64}$/.test(a) &&
    /^[0-9a-f]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
function createAuth(pool) {
  const secure = process.env.AUTH_COOKIE_SECURE === 'true';
  const origins = new Set(['http://127.0.0.1:3000', 'http://localhost:3000']);
  const attempts = new Map();
  function cookieOptions() {
    return {httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: HOURS * 3600000};
  }
  function clearCookie(res) {
    const {maxAge, ...options} = cookieOptions();
    res.clearCookie(COOKIE, options);
  }
  function publicUser(row) {
    return {
      account_id: row.account_id,
      username: row.username,
      role: row.role,
      client_id: row.client_id,
      name: row.role === 'anna' ? 'Anna' :
                                  [row.first_name, row.last_name].filter(Boolean).join(' ') || row.username
    };
  }
  // Resolve the session cookie to a user before downstream middleware reads req.user.
  async function loadSession(req, res, next) {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    res.set('Cache-Control', 'no-store');
    req.user = null;
    req.authSession = null;
    const token = cookieToken(req);
    if (!token)
      return next();
    try {
      const [rows] = await pool.execute(
        `SELECT s.token_hash, s.csrf_token, a.account_id, a.username, a.role, a.client_id, c.first_name, c.last_name
         FROM auth_sessions s JOIN auth_accounts a ON a.account_id = s.account_id
         LEFT JOIN clients c ON c.client_id = a.client_id
         WHERE s.token_hash = ? AND s.expires_at > CURRENT_TIMESTAMP`,
        [hashToken(token)]);
      if (rows.length) {
        req.user = publicUser(rows[0]);
        req.authSession = rows[0];
      } else
        clearCookie(res);
      next();
    } catch (e) {
      console.error('Session lookup failed:', e.code || e.name);
      res.status(503).json(
        {error: 'Login storage is unavailable. Check the database and auth-schema.sql installation.'});
    }
  }
  function requireLogin(req, res, next) {
    if (!req.user)
      return res.status(401).json({error: 'Please log in to continue.'});
    next();
  }
  const requireRole = role => (req, res, next) => requireLogin(req, res, () => {
    if (req.user.role !== role)
      return res.status(403).json({error: 'This action is not available to your account.'});
    // Compatibility identifiers are derived only from the authenticated account.
    req.quoteClientId = req.user.client_id;
    req.annaVerified = role === 'anna';
    next();
  });
  // Write requests check their origin and, for signed-in users, a session token for CSRF protection.
  function writeProtection(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method))
      return next();
    if (!origins.has(req.get('Origin')))
      return res.status(403).json({error: 'Submit this action from the local application.'});
    if (['/api/auth/login', '/api/auth/register'].includes(req.path)) {
      if (req.get('X-Requested-With') !== 'auth-page')
        return res.status(403).json({error: 'Use the login or registration page.'});
      return next();
    }
    requireLogin(req, res, () => {
      const token = req.get('X-CSRF-Token') || req.body?._csrf;
      if (!sameToken(token, req.authSession?.csrf_token))
        return res.status(403).json(
          {error: 'Your form has expired. Refresh the page before submitting again.'});
      next();
    });
  }
  // Protect browser pages before Express serves the HTML. API routes apply their own access checks.
  function pageGate(req, res, next) {
    if (!['GET', 'HEAD'].includes(req.method))
      return next();
    let pathname;
    try {
      pathname = posix.normalize('/' + decodeURIComponent(req.path).replace(/\\/g, '/')).toLowerCase();
    } catch {
      return res.status(400).send('Invalid path.');
    }
    if (pathname === '/')
      return res.redirect(req.user ? '/dashboard.html' : '/login.html');
    if (!pathname.endsWith('.html') || ['/login.html', '/register.html'].includes(pathname))
      return next();
    if (!req.user)
      return res.redirect('/login.html');
    const annaOnly = ['/catalog.html', '/anna-request.html', '/anna-order.html', '/bill-details.html'];
    const clientOnly = ['/project-request.html', '/order-details.html', '/client-bill.html'];
    if (
      (annaOnly.includes(pathname) && req.user.role !== 'anna') ||
      (clientOnly.includes(pathname) && req.user.role !== 'client')) {
      return res.status(403).send(
        'This page is not available to your account. <a href="/dashboard.html">Return to dashboard</a>');
    }
    next();
  }
  function limit(req, res, action, username = '') {
    const now = Date.now();
    for (const [key, entry] of attempts)
      if (entry.until <= now)
        attempts.delete(key);
    if (attempts.size >= 10000) {
      res.status(429).json({error: 'Please try again later.'});
      return false;
    }
    const keys =
      [`${action}:ip:${req.socket.remoteAddress}`, ...(username ? [`${action}:user:${username}`] : [])];
    if (keys.some(key => (attempts.get(key)?.count || 0) >= (key.includes(':user:') ? 10 : 30))) {
      res.set('Retry-After', '900');
      res.status(429).json({error: 'Too many attempts. Please wait 15 minutes.'});
      return false;
    }
    for (const key of keys) {
      const entry = attempts.get(key) || {count: 0, until: now + 900000};
      entry.count++;
      attempts.set(key, entry);
    }
    return true;
  }
  // Rotate the previous session and add the new one in the same transaction.
  async function newSession(accountId, oldToken) {
    const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();
      if (oldToken)
        await connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [hashToken(oldToken)]);
      await connection.execute('DELETE FROM auth_sessions WHERE expires_at <= CURRENT_TIMESTAMP');
      await connection.execute(
        `INSERT INTO auth_sessions (token_hash, account_id, csrf_token, expires_at)
        VALUES (?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 8 HOUR))`,
        [hashToken(token), accountId, csrf]);
      await connection.commit();
      return token;
    } catch (e) {
      if (connection)
        await connection.rollback().catch(() => {});
      throw e;
    } finally {
      connection?.release();
    }
  }
  // Routes for the browser to read its session, sign in, sign out, or register.
  function install(app) {
    app.get('/api/auth/me', (req, res) => {
      if (!req.user)
        return res.status(401).json({error: 'Not logged in.'});
      res.json({user: req.user, csrf_token: req.authSession.csrf_token});
    });
    app.post('/api/auth/login', async (req, res) => {
      const username = normalizeUsername(req.body?.username), password = req.body?.password;
      if (!limit(req, res, 'login', username.slice(0, 64)))
        return;
      if (!usernamePattern.test(username) || !validPassword(password))
        return res.status(401).json({error: 'Incorrect username or password.'});
      try {
        const [rows] = await pool.execute(
          'SELECT account_id, password_hash FROM auth_accounts WHERE username = ?', [username]);
        if (!await verifyPassword(password, rows[0]?.password_hash))
          return res.status(401).json({error: 'Incorrect username or password.'});
        const token = await newSession(rows[0].account_id, cookieToken(req));
        attempts.delete(`login:user:${username}`);
        res.cookie(COOKIE, token, cookieOptions());
        res.json({redirect: '/dashboard.html'});
      } catch (e) {
        console.error('Login failed:', e.code || e.name);
        res.status(503).json(
          {error: 'Could not log in. Check the database connection and authentication tables.'});
      }
    });
    app.post('/api/auth/logout', requireLogin, async (req, res) => {
      try {
        await pool.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [req.authSession.token_hash]);
        clearCookie(res);
        res.json({redirect: '/login.html'});
      } catch (e) {
        console.error('Logout failed:', e.code || e.name);
        res.status(503).json({error: 'Could not log out. Please try again.'});
      }
    });
    app.post('/api/auth/register', async (req, res) => {
      if (!limit(req, res, 'register'))
        return;
      const body = req.body || {}, text = key => typeof body[key] === 'string' ? body[key].trim() : '';
      const username = normalizeUsername(body.username), password = body.password;
      if (!demoCards.has(body.demo_card))
        return res.status(400).json({ error: 'Select a simulated credit card.' });
      const lengths = {first_name: 80, last_name: 80, address: 255, phone_number: 32, email: 254};
      if (
        !usernamePattern.test(username) || !validPassword(password) || body.confirm_password !== password ||
        Object.entries(lengths).some(([k, n]) => !text(k) || text(k).length > n) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text('email'))) {
        return res.status(400).json({
          error:
            'Check your details. Username: 3–64 letters, digits, dots, underscores or hyphens. Password: 12–128 characters; both entries must match.'
        });
      }
      let connection;
      try {
        const passwordHash = await hashPassword(password);
        connection = await pool.getConnection();
        await connection.beginTransaction();
        // Registration always creates a new client. It never claims an existing ID or grants staff access.
        const [client] = await connection.execute(
          `INSERT INTO clients
          (first_name, last_name, address, phone_number, email, payment_method_ref) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            text('first_name'), text('last_name'), text('address'), text('phone_number'), text('email'),
            body.demo_card
          ]);
        await connection.execute(
          `INSERT INTO auth_accounts (username, password_hash, role, client_id) VALUES (?, ?, 'client', ?)`,
          [username, passwordHash, client.insertId]);
        await connection.commit();
        res.status(201).json(
          {message: 'Account created. You can now log in.', redirect: '/login.html?registered=1'});
      } catch (e) {
        if (connection)
          await connection.rollback().catch(() => {});
        if (e.code === 'ER_DUP_ENTRY')
          return res.status(409).json({error: 'That username is already in use. Choose another username.'});
        console.error('Registration failed:', e.code || e.name);
        res.status(500).json({error: 'Could not create the account.'});
      } finally {
        connection?.release();
      }
    });
  }
  // For a request or quote, check its owner before the route reads the record.
  function recordAccess(kind) {
    return async (req, res, next) => {
      if (!req.user)
        return res.status(401).json({error: 'Please log in to continue.'});
      const id = req.params[kind === 'quote' ? 'quoteId' : 'requestId'];
      if (!/^[1-9]\d{0,9}$/.test(id || '') || Number(id) > 4294967295)
        return res.status(400).json({error: 'Invalid record ID.'});
      try {
        const sql = kind === 'quote' ?
          `SELECT pr.client_id FROM quotes q JOIN project_requests pr ON pr.request_id = q.request_id WHERE q.quote_id = ?` :
          `SELECT client_id FROM project_requests WHERE request_id = ?`;
        const [rows] = await pool.execute(sql, [id]);
        if (
          !rows.length ||
          (req.user.role !== 'anna' && Number(rows[0].client_id) !== Number(req.user.client_id))) {
          return res.status(404).json({error: 'Record not found or not accessible.'});
        }
        req.recordClientId = Number(rows[0].client_id);
        next();
      } catch (e) {
        console.error('Access check failed:', e.code || e.name);
        res.status(500).json({error: 'Could not check access.'});
      }
    };
  }
  return {loadSession, writeProtection, pageGate, install, requireLogin, requireRole, recordAccess};
}
module.exports = {
  createAuth,
  cookieToken,
  hashToken,
  sameToken
};
