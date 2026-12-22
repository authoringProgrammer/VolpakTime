const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const pool = require('../db/pool');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = Router();
router.use(authenticate);

// Anyone: get geo config
router.get('/', async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM geo_config WHERE id = 1');
  res.json(rows[0] || { lat: 41.538592, lng: 2.167456, radius: 500 });
});

// Admin: update geo config
router.put(
  '/',
  requireRole('admin'),
  body('lat').isFloat({ min: -90, max: 90 }),
  body('lng').isFloat({ min: -180, max: 180 }),
  body('radius').isInt({ min: 50, max: 5000 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { lat, lng, radius } = req.body;

    const { rows } = await pool.query(
      `UPDATE geo_config SET lat = $1, lng = $2, radius = $3 WHERE id = 1 RETURNING *`,
      [lat, lng, radius]
    );

    res.json(rows[0]);
  }
);

module.exports = router;
