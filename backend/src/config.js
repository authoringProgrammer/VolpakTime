require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'volpaktime',
    user: process.env.DB_USER || 'volpaktime_user',
    password: process.env.DB_PASSWORD,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessTTL: process.env.JWT_ACCESS_TTL || '15m',
    refreshTTL: process.env.JWT_REFRESH_TTL || '7d',
  },

  cors: {
    origin: process.env.CORS_ORIGIN || 'https://time.volpak.com',
  },

  rateLimit: {
    loginMax: parseInt(process.env.LOGIN_RATE_LIMIT_MAX) || 5,
    loginWindowMs: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS) || 60000,
  },
};
