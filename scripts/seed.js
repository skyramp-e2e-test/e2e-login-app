// Creates the schema and the admin user from ADMIN_USERNAME / ADMIN_PASSWORD. Never prints either value.
const { Pool } = require('pg');
const { hashPassword } = require('../src/passwords');

async function main() {
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    if (!username || !password) {
        console.error('Seed error: ADMIN_USERNAME and ADMIN_PASSWORD must both be set');
        process.exit(1);
    }
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pool.query(`CREATE TABLE IF NOT EXISTS users (
        id serial PRIMARY KEY, username text UNIQUE NOT NULL, role text NOT NULL, password_hash text NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS projects (
        id serial PRIMARY KEY, name text NOT NULL, owner text NOT NULL, archived boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now())`);
    await pool.query(
        `INSERT INTO users (username, role, password_hash) VALUES ($1, 'admin', $2)
         ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin'`,
        [username, await hashPassword(password)],
    );
    const { rowCount } = await pool.query('SELECT 1 FROM projects');
    if (!rowCount) await pool.query("INSERT INTO projects (name, owner) VALUES ('Website refresh', $1), ('Mobile app', $1)", [username]);
    console.log('Seed done: admin user ready');
    await pool.end();
}
main().catch((e) => { console.error('Seed error: ' + e.message); process.exit(1); });
