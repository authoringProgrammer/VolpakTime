const bcrypt = require('bcrypt');
const pool = require('./pool');

async function seed() {
  const email = process.argv[2];
  const password = process.argv[3];
  const name = process.argv[4] || 'Admin';

  if (!email || !password) {
    console.error('Usage: node src/db/seed.js <email> <password> [name]');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);

  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = $2, role = 'admin'
     RETURNING id`,
    [email, hash, name]
  );

  const userId = rows[0].id;

  await pool.query(
    `INSERT INTO schedules (user_id, mon_thu_minutes, fri_minutes)
     VALUES ($1, 510, 360)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );

  console.log(`Admin user "${email}" created/updated with id ${userId}.`);
  await pool.end();
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
