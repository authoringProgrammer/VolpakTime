const { Router } = require('express');
const { body, param, query, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate);

// Worker: see own special days
router.get('/mine', async (req, res) => {
  let sql = 'SELECT * FROM special_days WHERE user_id = $1';
  const params = [req.user.id];

  if (req.query.from) {
    params.push(req.query.from);
    sql += ` AND day_date >= $${params.length}`;
  }
  if (req.query.to) {
    params.push(req.query.to);
    sql += ` AND day_date <= $${params.length}`;
  }

  sql += ' ORDER BY day_date';
  const { rows } = await pool.query(sql, params);
  res.json(rows);
});

// Admin: list special days (optionally filtered by user)
router.get(
  '/',
  requireRole('admin'),
  query('user_id').optional().isUUID(),
  async (req, res) => {
    let sql = `SELECT sd.*, u.name AS user_name
               FROM special_days sd JOIN users u ON u.id = sd.user_id`;
    const params = [];

    if (req.query.user_id) {
      params.push(req.query.user_id);
      sql += ' WHERE sd.user_id = $1';
    }

    sql += ' ORDER BY sd.day_date DESC';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// Admin: create/update special day
router.post(
  '/',
  requireRole('admin'),
  body('user_id').isUUID(),
  body('day_date').isDate(),
  body('type').isIn(['vacaciones', 'festivo', 'viaje', 'baja']),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { user_id, day_date, type } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO special_days (user_id, day_date, type, set_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, day_date) DO UPDATE SET type = $3, set_by = $4
       RETURNING *`,
      [user_id, day_date, type, req.user.id]
    );

    res.status(201).json(rows[0]);
  }
);

// Admin: bulk create special days
router.post(
  '/bulk',
  requireRole('admin'),
  body('user_ids').isArray({ min: 1 }),
  body('user_ids.*').isUUID(),
  body('dates').isArray({ min: 1 }),
  body('dates.*').isDate(),
  body('type').isIn(['vacaciones', 'festivo', 'viaje', 'baja']),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { user_ids, dates, type } = req.body;
    const results = [];

    for (const user_id of user_ids) {
      for (const day_date of dates) {
        const { rows } = await pool.query(
          `INSERT INTO special_days (user_id, day_date, type, set_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, day_date) DO UPDATE SET type = $3, set_by = $4
           RETURNING *`,
          [user_id, day_date, type, req.user.id]
        );
        results.push(rows[0]);
      }
    }

    res.status(201).json(results);
  }
);

// Admin: delete special day
router.delete(
  '/:id',
  requireRole('admin'),
  param('id').isUUID(),
  async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM special_days WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Día especial no encontrado' });
    res.json({ ok: true });
  }
);

module.exports = router;
