const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const config = require('../config');
const authenticate = require('../middleware/auth');

const router = Router();

function accessToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwt.secret, {
    expiresIn: config.jwt.accessTTL,
  });
}

async function createRefreshToken(userId) {
  const raw = crypto.randomBytes(48).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, hash, expires]
  );
  return raw;
}

router.post(
  '/login',
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { email, password } = req.body;
    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (!rows.length) return res.status(401).json({ error: 'Credenciales incorrectas' });

    const user = rows[0];
    if (!user.active) return res.status(403).json({ error: 'Cuenta desactivada' });

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Credenciales incorrectas' });

    const access = accessToken(user);
    const refresh = await createRefreshToken(user.id);

    res.json({
      access_token: access,
      refresh_token: refresh,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  }
);

router.post(
  '/refresh',
  body('refresh_token').notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const raw = req.body.refresh_token;
    const hash = crypto.createHash('sha256').update(raw).digest('hex');

    const { rows } = await pool.query(
      `SELECT rt.*, u.role, u.active FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1 AND rt.revoked = FALSE AND rt.expires_at > NOW()`,
      [hash]
    );

    if (!rows.length) return res.status(401).json({ error: 'Refresh token inválido' });
    if (!rows[0].active) return res.status(403).json({ error: 'Cuenta desactivada' });

    await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1', [rows[0].id]);

    const user = { id: rows[0].user_id, role: rows[0].role };
    const access = accessToken(user);
    const refresh = await createRefreshToken(user.id);

    res.json({ access_token: access, refresh_token: refresh });
  }
);

router.post('/logout', authenticate, async (req, res) => {
  const raw = req.body.refresh_token;
  if (raw) {
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    await pool.query(
      'UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1 AND user_id = $2',
      [hash, req.user.id]
    );
  }
  res.json({ ok: true });
});

// Windows Authentication (SSO) - IIS passes the authenticated user via header
router.get('/windows', async (req, res) => {
  // IIS sets X-Remote-User when Windows Authentication succeeds
  // Format can be: DOMAIN\username or username@domain.com
  const remoteUser = req.headers['x-remote-user'] || req.headers['x-iis-windowsauthtoken'];
  if (!remoteUser) {
    return res.status(401).json({ error: 'No Windows credentials received', available: false });
  }

  // Extract email: handle DOMAIN\user and user@domain formats
  let email;
  if (remoteUser.includes('@')) {
    email = remoteUser.toLowerCase();
  } else if (remoteUser.includes('\\')) {
    const username = remoteUser.split('\\')[1];
    email = (username + '@volpak.com').toLowerCase();
  } else {
    email = (remoteUser + '@volpak.com').toLowerCase();
  }

  const { rows } = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1', [email]);
  if (!rows.length) {
    return res.status(404).json({ error: 'Usuario Windows no registrado en VolpakTime', email, available: true });
  }

  const user = rows[0];
  if (!user.active) return res.status(403).json({ error: 'Cuenta desactivada' });

  const access = accessToken(user);
  const refresh = await createRefreshToken(user.id);

  res.json({
    access_token: access,
    refresh_token: refresh,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    sso: true
  });
});

router.get('/me', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, email, name, role FROM users WHERE id = $1',
    [req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
  res.json(rows[0]);
});

router.post(
  '/geo-consent',
  authenticate,
  body('accepted').isBoolean(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    await pool.query(
      `INSERT INTO geo_consent_log (user_id, accepted, ip_address, user_agent)
       VALUES ($1, $2, $3, $4)`,
      [req.user.id, req.body.accepted, req.ip, req.headers['user-agent'] || '']
    );
    res.json({ ok: true });
  }
);

router.post(
  '/change-password',
  authenticate,
  body('current_password').notEmpty(),
  body('new_password').isLength({ min: 8 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const match = await bcrypt.compare(req.body.current_password, rows[0].password_hash);
    if (!match) return res.status(401).json({ error: 'Contraseña actual incorrecta' });

    const hash = await bcrypt.hash(req.body.new_password, 12);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1', [req.user.id]);

    res.json({ ok: true });
  }
);

module.exports = router;
