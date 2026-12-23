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
  param('id').isUUID(),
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
  param('id').isUUID(),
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

    sql += ' ORDER BY entry_date, time, created_at';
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

// --- Map: entries with geolocation ---

router.get(
  '/geo-entries',
  query('from').optional().isDate(),
  query('to').optional().isDate(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    let sql = `SELECT te.id, te.entry_date, te.type, te.time, te.work_mode,
                      te.latitude, te.longitude, te.accuracy, te.is_manual,
                      te.created_at, te.modified_at,
                      u.name AS user_name, u.email AS user_email
               FROM time_entries te
               JOIN users u ON u.id = te.user_id
               WHERE te.latitude IS NOT NULL`;
    const params = [];

    // Support multiple user_id query params
    let userIds = req.query.user_id;
    if (userIds) {
      if (!Array.isArray(userIds)) userIds = [userIds];
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      userIds = userIds.filter(id => uuidRegex.test(id));
      if (userIds.length) {
        const placeholders = userIds.map((_, i) => `$${params.length + i + 1}`).join(',');
        params.push(...userIds);
        sql += ` AND te.user_id IN (${placeholders})`;
      }
    }
    if (req.query.from) {
      params.push(req.query.from);
      sql += ` AND te.entry_date >= $${params.length}`;
    }
    if (req.query.to) {
      params.push(req.query.to);
      sql += ` AND te.entry_date <= $${params.length}`;
    }

    sql += ' ORDER BY te.entry_date DESC, te.time DESC';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// --- View any user's special days ---

router.get(
  '/users/:id/special-days',
  param('id').isUUID(),
  query('from').optional().isDate(),
  query('to').optional().isDate(),
  async (req, res) => {
    let sql = 'SELECT * FROM special_days WHERE user_id = $1';
    const params = [req.params.id];
    if (req.query.from) { params.push(req.query.from); sql += ` AND day_date >= $${params.length}`; }
    if (req.query.to) { params.push(req.query.to); sql += ` AND day_date <= $${params.length}`; }
    sql += ' ORDER BY day_date';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// --- View any user's schedule ---

router.get(
  '/users/:id/schedule',
  param('id').isUUID(),
  async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM schedules WHERE user_id = $1', [req.params.id]);
    res.json(rows[0] || { mon_thu_minutes: 510, fri_minutes: 360 });
  }
);

// --- Import legacy JSON data ---

router.post(
  '/import',
  body('user_id').isUUID(),
  body('data').isObject(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { user_id, data } = req.body;
    const client = await pool.connect();
    let entryCount = 0, specialCount = 0;

    try {
      await client.query('BEGIN');

      // Import entries
      const entries = data.entries || {};
      for (const [date, dayEntries] of Object.entries(entries)) {
        for (const e of dayEntries) {
          const type = e.tipo === 'entrada' ? 'entrada'
            : e.tipo === 'pausa' ? 'pausa'
            : e.tipo === 'vuelta' ? 'vuelta'
            : e.tipo === 'salida' ? 'salida'
            : e.tipo === 'trayecto_inicio' ? 'trayecto_inicio'
            : e.tipo === 'trayecto_fin' ? 'trayecto_fin'
            : null;
          if (!type) continue;

          await client.query(
            `INSERT INTO time_entries (user_id, entry_date, type, time, auto, is_manual)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [user_id, date, type, e.hora + ':00', e.auto !== false, e.auto === false]
          );
          entryCount++;
        }
      }

      // Import special days
      const special = data.special || {};
      for (const [date, type] of Object.entries(special)) {
        const validTypes = ['vacaciones', 'festivo', 'viaje', 'baja'];
        if (!validTypes.includes(type)) continue;

        await client.query(
          `INSERT INTO special_days (user_id, day_date, type, set_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, day_date) DO UPDATE SET type = $3`,
          [user_id, date, type, req.user.id]
        );
        specialCount++;
      }

      // Import schedule
      if (data.schedule) {
        const lj = data.schedule.lj || 510;
        const v = data.schedule.v || 360;
        await client.query(
          `INSERT INTO schedules (user_id, mon_thu_minutes, fri_minutes)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET mon_thu_minutes = $2, fri_minutes = $3`,
          [user_id, lj, v]
        );
      }

      await client.query('COMMIT');
      res.json({ ok: true, entries_imported: entryCount, special_days_imported: specialCount });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

module.exports = router;
