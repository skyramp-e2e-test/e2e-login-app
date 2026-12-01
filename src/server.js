const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');
const { verifyPassword } = require('./passwords');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(require('path').join(__dirname, '..', 'public'), { index: false }));

// Sessions live in memory: a random id in an HttpOnly cookie. No signing key needed.
const sessions = new Map();
function sessionOf(req) {
    const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
    return m ? sessions.get(m[1]) : undefined;
}
function requireLogin(req, res, next) {
    const s = sessionOf(req);
    if (!s) return req.path.startsWith('/api/') ? res.status(401).json({ error: 'sign in first' }) : res.redirect('/login');
    req.user = s;
    next();
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/', (req, res) => res.redirect(sessionOf(req) ? '/projects' : '/login'));
app.get('/login', (_req, res) => res.sendFile(require('path').join(__dirname, '..', 'public', 'login.html')));
app.post('/login', async (req, res) => {
    const { username, password } = req.body || {};
    const { rows } = await pool.query('SELECT username, role, password_hash FROM users WHERE username = $1', [username || '']);
    if (!rows.length || !(await verifyPassword(password || '', rows[0].password_hash))) {
        return res.status(401).redirect('/login?error=1');
    }
    const sid = crypto.randomBytes(32).toString('hex');
    sessions.set(sid, { username: rows[0].username, role: rows[0].role });
    res.setHeader('set-cookie', 'sid=' + sid + '; HttpOnly; SameSite=Lax; Path=/');
    res.redirect('/projects');
});
app.post('/logout', (req, res) => {
    const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
    if (m) sessions.delete(m[1]);
    res.setHeader('set-cookie', 'sid=; Max-Age=0; Path=/');
    res.redirect('/login');
});

// Everything below needs a signed-in user.
app.get('/projects', requireLogin, (_req, res) => res.sendFile(require('path').join(__dirname, '..', 'public', 'projects.html')));
app.get('/api/me', requireLogin, (req, res) => res.json(req.user));
app.get('/api/projects', requireLogin, async (_req, res) => {
    const { rows } = await pool.query('SELECT id, name, owner, archived FROM projects ORDER BY id');
    res.json({ items: rows });
});
app.post('/api/projects', requireLogin, async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query('INSERT INTO projects (name, owner) VALUES ($1, $2) RETURNING id, name, owner, archived', [req.body.name, req.user.username]);
    res.status(201).json(rows[0]);
});

app.post('/api/projects/:id/archive', requireLogin, async (req, res) => {
    const { rows } = await pool.query('UPDATE projects SET archived = true WHERE id = $1 RETURNING id, name, owner, archived', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'no such project' });
    res.json(rows[0]);
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('projects app listening on ' + port));
