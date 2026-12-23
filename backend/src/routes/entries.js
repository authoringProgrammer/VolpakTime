const { Router } = require('express');
const { body, param, query, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');

const router = Router();
router.use(authenticate);

router.post(
  '/',
  body('type').isIn(['entrada', 'pausa', 'vuelta', 'salida', 'trayecto_inicio', 'trayecto_fin']),
  body('entry_date').isDate(),
  body('time').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('work_mode').optional().isIn(['oficina', 'teletrabajo', 'viaje']),
  body('latitude').optional().isFloat({ min: -90, max: 90 }),
  body('longitude').optional().isFloat({ min: -180, max: 180 }),
  body('accuracy').optional().isFloat({ min: 0 }),
  body('is_manual').optional().isBoolean(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { type, entry_date, time, work_mode, latitude, longitude, accuracy } = req.body;

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const nowHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const isManual = req.body.is_manual === true || entry_date < todayStr || (entry_date === todayStr && time < nowHM);

    const { rows } = await pool.query(
      `INSERT INTO time_entries (user_id, entry_date, type, time, work_mode, latitude, longitude, accuracy, is_manual, auto)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [req.user.id, entry_date, type, time, work_mode || null, latitude || null, longitude || null, accuracy || null, isManual, !isManual]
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

    sql += ' ORDER BY entry_date, time, created_at';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

router.get('/today', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM time_entries
     WHERE user_id = $1 AND entry_date = CURRENT_DATE
     ORDER BY time, created_at`,
    [req.user.id]
  );
  res.json(rows);
});

router.patch(
  '/:id',
  param('id').isUUID(),
  body('time').optional().matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('type').optional().isIn(['entrada', 'pausa', 'vuelta', 'salida', 'trayecto_inicio', 'trayecto_fin']),
  body('work_mode').optional().isIn(['oficina', 'teletrabajo', 'viaje']),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const fields = [];
    const params = [];
    let i = 1;

    for (const key of ['time', 'type', 'work_mode']) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${i++}`);
        params.push(req.body[key]);
      }
    }

    if (!fields.length) return res.status(400).json({ error: 'Nada que actualizar' });

    fields.push(`modified_at = NOW()`);
    fields.push(`modified_by = $${i++}`);
    params.push(req.user.id);

    params.push(req.params.id);
    params.push(req.user.id);
    const { rows } = await pool.query(
      `UPDATE time_entries SET ${fields.join(', ')} WHERE id = $${i} AND user_id = $${i + 1} RETURNING *`,
      params
    );

    if (!rows.length) return res.status(404).json({ error: 'Registro no encontrado' });
    res.json(rows[0]);
  }
);

router.delete(
  '/:id',
  param('id').isUUID(),
  async (req, res) => {
    const { rowCount } = await pool.query(
      'DELETE FROM time_entries WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'Registro no encontrado' });
    res.json({ ok: true });
  }
);

module.exports = router;
