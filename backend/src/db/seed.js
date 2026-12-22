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

  await pool.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = $2, role = 'admin'`,
    [email, hash, name]
  );

  console.log(`Admin user "${email}" created/updated.`);
  await pool.end();
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
