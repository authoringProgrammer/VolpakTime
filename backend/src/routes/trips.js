const { Router } = require('express');
const { body, param, query, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate);

// Worker: see own trips (via trip_users)
router.get('/mine', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.*,
       (SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'email', u.email))
        FROM trip_users tu2 JOIN users u ON u.id = tu2.user_id
        WHERE tu2.trip_id = t.id) AS users
     FROM trips t
     JOIN trip_users tu ON tu.trip_id = t.id
     WHERE tu.user_id = $1
     ORDER BY t.start_date DESC`,
    [req.user.id]
  );
  res.json(rows);
});

// Admin: list trips (optionally filtered by user)
router.get(
  '/',
  requireRole('admin'),
  query('user_id').optional().isUUID(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    let sql = `SELECT t.*,
                 (SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'email', u.email))
                  FROM trip_users tu2 JOIN users u ON u.id = tu2.user_id
                  WHERE tu2.trip_id = t.id) AS users
               FROM trips t`;
    const params = [];

    if (req.query.user_id) {
      sql += ` JOIN trip_users tu ON tu.trip_id = t.id WHERE tu.user_id = $1`;
      params.push(req.query.user_id);
    }

    sql += ' ORDER BY t.start_date DESC';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }
);

// Admin: create trip with multiple users
router.post(
  '/',
  requireRole('admin'),
  body('user_ids').isArray({ min: 1 }),
  body('user_ids.*').isUUID(),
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

    const { user_ids, start_date, end_date, client_name, destination, project, machine, notes } = req.body;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const { rows } = await client.query(
        `INSERT INTO trips (start_date, end_date, client_name, destination, project, machine, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [start_date, end_date, client_name, destination, project || null, machine || null, notes || null, req.user.id]
      );
      const trip = rows[0];

      for (const uid of user_ids) {
        await client.query(
          'INSERT INTO trip_users (trip_id, user_id) VALUES ($1, $2)',
          [trip.id, uid]
        );
      }

      await client.query('COMMIT');

      trip.users = user_ids;
      res.status(201).json(trip);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Admin: update trip
router.patch(
  '/:id',
  requireRole('admin'),
  param('id').isUUID(),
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

    if (!fields.length && !req.body.user_ids) return res.status(400).json({ error: 'Nada que actualizar' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      let trip;
      if (fields.length) {
        params.push(req.params.id);
        const { rows } = await client.query(
          `UPDATE trips SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`,
          params
        );
        if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Viaje no encontrado' }); }
        trip = rows[0];
      } else {
        const { rows } = await client.query('SELECT * FROM trips WHERE id = $1', [req.params.id]);
        if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Viaje no encontrado' }); }
        trip = rows[0];
      }

      if (req.body.user_ids && Array.isArray(req.body.user_ids)) {
        await client.query('DELETE FROM trip_users WHERE trip_id = $1', [req.params.id]);
        for (const uid of req.body.user_ids) {
          await client.query('INSERT INTO trip_users (trip_id, user_id) VALUES ($1, $2)', [req.params.id, uid]);
        }
      }

      await client.query('COMMIT');
      res.json(trip);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Admin: delete trip
router.delete(
  '/:id',
  requireRole('admin'),
  param('id').isUUID(),
  async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM trips WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Viaje no encontrado' });
    res.json({ ok: true });
  }
);

module.exports = router;
