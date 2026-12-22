const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('./config');

const authRoutes = require('./routes/auth');
const entriesRoutes = require('./routes/entries');
const adminRoutes = require('./routes/admin');
const tripsRoutes = require('./routes/trips');
const specialDaysRoutes = require('./routes/specialDays');
const scheduleRoutes = require('./routes/schedule');
const geoConfigRoutes = require('./routes/geoConfig');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.cors.origin, credentials: true }));
app.use(express.json());

const loginLimiter = rateLimit({
  windowMs: config.rateLimit.loginWindowMs,
  max: config.rateLimit.loginMax,
  message: { error: 'Demasiados intentos de login. Inténtalo más tarde.' },
});

app.use('/api/auth/login', loginLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/entries', entriesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/trips', tripsRoutes);
app.use('/api/special-days', specialDaysRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/geo-config', geoConfigRoutes);

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

app.listen(config.port, () => {
  console.log(`VolpakTime API running on port ${config.port}`);
});
