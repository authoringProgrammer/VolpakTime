const { Router } = require('express');
const { body, param, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate);

// Get own schedule
router.get('/mine', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM schedules WHERE user_id = $1', [req.user.id]);
  if (!rows.length) {
    return res.json({ user_id: req.user.id, mon_thu_minutes: 510, fri_minutes: 360 });
  }
  res.json(rows[0]);
});

// Admin: get any user's schedule
router.get(
  '/:userId',
  requireRole('admin'),
  param('userId').isUUID(),
  async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM schedules WHERE user_id = $1', [req.params.userId]);
    if (!rows.length) {
      return res.json({ user_id: req.params.userId, mon_thu_minutes: 510, fri_minutes: 360 });
    }
    res.json(rows[0]);
  }
);

// Admin: set any user's schedule
router.put(
  '/:userId',
  requireRole('admin'),
  param('userId').isUUID(),
  body('mon_thu_minutes').isInt({ min: 0, max: 1440 }),
  body('fri_minutes').isInt({ min: 0, max: 1440 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { mon_thu_minutes, fri_minutes } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO schedules (user_id, mon_thu_minutes, fri_minutes)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET mon_thu_minutes = $2, fri_minutes = $3
       RETURNING *`,
      [req.params.userId, mon_thu_minutes, fri_minutes]
    );

    res.json(rows[0]);
  }
);

module.exports = router;
