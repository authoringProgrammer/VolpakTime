const { Router } = require('express');
const { body, param, query, validationResult } = require('express-validator');
const bcrypt = require('bcrypt');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate, requireRole('admin'));

// --- Users ---

router.get('/users', async (_req, res) => {
  const { rows } = await pool.query(
    'SELECT id, email, name, role, active, created_at FROM users ORDER BY name'
  );
  res.json(rows);
});

router.post(
  '/users',
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }),
  body('name').trim().notEmpty(),
  body('role').isIn(['admin', 'worker']),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { email, password, name, role } = req.body;
    const hash = await bcrypt.hash(password, 12);

    try {
      const { rows } = await pool.query(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, name, role, active, created_at`,
        [email, hash, name, role]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'Email ya registrado' });
      throw err;
    }
  }
);

router.patch(
  '/users/:id',
  param('id').isInt(),
  body('name').optional().trim().notEmpty(),
  body('role').optional().isIn(['admin', 'worker']),
  body('active').optional().isBoolean(),
  body('password').optional().isLength({ min: 8 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const fields = [];
    const params = [];
    let i = 1;

    for (const key of ['name', 'role', 'active']) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${i++}`);
        params.push(req.body[key]);
      }
    }

    if (req.body.password) {
      const hash = await bcrypt.hash(req.body.password, 12);
      fields.push(`password_hash = $${i++}`);
      params.push(hash);
    }

    if (!fields.length) return res.status(400).json({ error: 'Nada que actualizar' });

    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${i}
       RETURNING id, email, name, role, active`,
      params
    );

    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  }
);

// --- View any user's entries ---

router.get(
  '/users/:id/entries',
  param('id').isInt(),
  query('from').optional().isDate(),
  query('to').optional().isDate(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    let sql = 'SELECT * FROM time_entries WHERE user_id = $1';
    const params = [req.params.id];

    if (req.query.from) {
      params.push(req.query.from);
      sql += ` AND entry_date >= $${params.length}`;
    }
    if (req.query.to) {
      params.push(req.query.to);
      sql += ` AND entry_date <= $${params.length}`;
    }

    sql += ' ORDER BY entry_date, time';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// --- Dashboard: today's status for all users ---

router.get('/dashboard', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT u.id, u.name, u.email,
      (SELECT json_agg(te ORDER BY te.time)
       FROM time_entries te
       WHERE te.user_id = u.id AND te.entry_date = CURRENT_DATE) AS today_entries
    FROM users u
    WHERE u.active = TRUE
    ORDER BY u.name
  `);
  res.json(rows);
});

module.exports = router;
