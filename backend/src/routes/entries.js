const { Router } = require('express');
const { body, query, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');

const router = Router();
router.use(authenticate);

router.post(
  '/',
  body('type').isIn([
    'entrada', 'pausa', 'vuelta', 'salida',
    'trayecto_inicio', 'trayecto_fin',
  ]),
  body('entry_date').isDate(),
  body('time').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('work_mode').optional().isIn(['oficina', 'teletrabajo', 'viaje']),
  body('latitude').optional().isFloat({ min: -90, max: 90 }),
  body('longitude').optional().isFloat({ min: -180, max: 180 }),
  body('accuracy').optional().isFloat({ min: 0 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { type, entry_date, time, work_mode, latitude, longitude, accuracy } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO time_entries (user_id, entry_date, type, time, work_mode, latitude, longitude, accuracy)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [req.user.id, entry_date, type, time, work_mode || null, latitude || null, longitude || null, accuracy || null]
    );

    res.status(201).json(rows[0]);
  }
);

router.get(
  '/',
  query('from').optional().isDate(),
  query('to').optional().isDate(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    let sql = 'SELECT * FROM time_entries WHERE user_id = $1';
    const params = [req.user.id];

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

router.get('/today', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM time_entries
     WHERE user_id = $1 AND entry_date = CURRENT_DATE
     ORDER BY time`,
    [req.user.id]
  );
  res.json(rows);
});

router.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query(
    'DELETE FROM time_entries WHERE id = $1 AND user_id = $2',
    [req.params.id, req.user.id]
  );
  if (!rowCount) return res.status(404).json({ error: 'Registro no encontrado' });
  res.json({ ok: true });
});

module.exports = router;
