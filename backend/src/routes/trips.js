const { Router } = require('express');
const { body, param, query, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate);

// Worker: see own trips
router.get('/mine', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM trips WHERE user_id = $1 ORDER BY start_date DESC',
    [req.user.id]
  );
  res.json(rows);
});

// Admin: list trips (optionally filtered by user)
router.get(
  '/',
  requireRole('admin'),
  query('user_id').optional().isInt(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    let sql = 'SELECT t.*, u.name AS user_name FROM trips t JOIN users u ON u.id = t.user_id';
    const params = [];

    if (req.query.user_id) {
      params.push(req.query.user_id);
      sql += ' WHERE t.user_id = $1';
    }

    sql += ' ORDER BY t.start_date DESC';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// Admin: create trip
router.post(
  '/',
  requireRole('admin'),
  body('user_id').isInt(),
  body('start_date').isDate(),
  body('end_date').isDate(),
  body('client_name').trim().notEmpty(),
  body('destination').trim().notEmpty(),
  body('project').optional().trim(),
  body('machine').optional().trim(),
  body('notes').optional().trim(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { user_id, start_date, end_date, client_name, destination, project, machine, notes } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO trips (user_id, start_date, end_date, client_name, destination, project, machine, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [user_id, start_date, end_date, client_name, destination, project || null, machine || null, notes || null, req.user.id]
    );

    res.status(201).json(rows[0]);
  }
);

// Admin: update trip
router.patch(
  '/:id',
  requireRole('admin'),
  param('id').isInt(),
  async (req, res) => {
    const allowed = ['start_date', 'end_date', 'client_name', 'destination', 'project', 'machine', 'notes'];
    const fields = [];
    const params = [];
    let i = 1;

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${i++}`);
        params.push(req.body[key]);
      }
    }

    if (!fields.length) return res.status(400).json({ error: 'Nada que actualizar' });

    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE trips SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`,
      params
    );

    if (!rows.length) return res.status(404).json({ error: 'Viaje no encontrado' });
    res.json(rows[0]);
  }
);

// Admin: delete trip
router.delete(
  '/:id',
  requireRole('admin'),
  param('id').isInt(),
  async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM trips WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Viaje no encontrado' });
    res.json({ ok: true });
  }
);

module.exports = router;
