import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initFeatures, handleFeatures, getTvPlaylist } from './features.js';
import { initStudent, handleStudentPublic, handleStudentAdmin } from './student.js';
import { initMedia, readMedia, uploadMedia } from './media.js';

const root = dirname(fileURLToPath(import.meta.url));
const zone = 'America/Cuiaba';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const iso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const addMonths = (date, n) => { const [y, m, d] = date.split('-').map(Number); const target = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate(); return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`; };
const dayBefore = (date) => new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
const hashPassword = (password, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
const verifyPassword = (password, stored) => { const [salt, hash] = stored.split(':'); return timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(password, salt, 64)); };
const digest = (token) => createHash('sha256').update(token).digest('hex');
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const requiredText = (value, label, max = 120) => { const v = String(value ?? '').trim(); if (!v || v.length > max) throw bad(`${label} deve ter entre 1 e ${max} caracteres`); return v; };
const positiveId = (value) => { const n = Number(value); if (!Number.isSafeInteger(n) || n < 1) throw bad('ID inválido'); return n; };
const emailValue = (value) => { const v = requiredText(value, 'E-mail', 254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw bad('E-mail inválido'); return v; };

export function createApp({ dbPath = process.env.DB_PATH || join(root, 'data', 'heyfit.sqlite'), adminEmail = process.env.ADMIN_EMAIL, adminPassword = process.env.ADMIN_PASSWORD, adminName = process.env.ADMIN_NAME, mediaDir = process.env.MEDIA_DIR || join(root,'data','media') } = {}) {
  if (!adminEmail || !adminPassword || adminPassword.length < 12) throw new Error('Defina ADMIN_EMAIL e ADMIN_PASSWORD com pelo menos 12 caracteres.');
  if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  const liveClients = new Set();
  let liveRevision = 0;
  const subscribeLive = (req, res, scope) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(`retry: 1000\nevent: ready\ndata: ${JSON.stringify({ revision: liveRevision })}\n\n`);
    const client = { res, scope };
    liveClients.add(client);
    const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 20000);
    res.on('close', () => { clearInterval(heartbeat); liveClients.delete(client); });
  };
  const publishLive = (path) => {
    liveRevision++;
    const data = `event: update\ndata: ${JSON.stringify({ revision: liveRevision, path })}\n\n`;
    for (const client of liveClients) {
      if (client.scope === 'tv' && !/^\/api\/(campaigns|classes|screens|staff|media)/.test(path)) continue;
      client.res.write(data);
    }
  };
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admins(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents>0), duration_months INTEGER NOT NULL CHECK(duration_months BETWEEN 1 AND 36), active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS subscriptions (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), plan_id INTEGER NOT NULL REFERENCES plans(id), start_date TEXT NOT NULL, end_date TEXT NOT NULL, price_cents INTEGER NOT NULL, duration_months INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS invoices (id INTEGER PRIMARY KEY, subscription_id INTEGER NOT NULL REFERENCES subscriptions(id), period_index INTEGER NOT NULL, due_date TEXT NOT NULL, amount_cents INTEGER NOT NULL, paid_at TEXT, UNIQUE(subscription_id, period_index));
    CREATE TABLE IF NOT EXISTS checkins (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), visit_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(member_id, visit_date));`);
  initFeatures(db);
  initMedia(db,mediaDir);
  if (!db.prepare('PRAGMA table_info(members)').all().some(column => column.name === 'photo_path')) db.exec('ALTER TABLE members ADD COLUMN photo_path TEXT');
  const admin = db.prepare('SELECT id FROM admins WHERE email=?').get(emailValue(adminEmail));
  if (!admin) db.prepare('INSERT INTO admins(email,password_hash) VALUES (?,?)').run(emailValue(adminEmail), hashPassword(adminPassword));
  initStudent(db,adminName);

  const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
  const body = async (req, limit = 100000) => { let data = ''; for await (const chunk of req) { data += chunk; if (data.length > limit) throw bad('Requisição muito grande', 413); } try { return data ? JSON.parse(data) : {}; } catch { throw bad('JSON inválido'); } };
  const cookie = (token, maxAge) => `heyfit_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
  const currentAdmin = (req) => { const token = /(?:^|;\s*)heyfit_session=([^;]+)/.exec(req.headers.cookie || '')?.[1]; if (!token) return null; return db.prepare('SELECT a.id,a.email,a.display_name FROM sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=? AND s.expires_at>?').get(digest(token), Date.now()) || null; };
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const member = (id) => one('SELECT * FROM members WHERE id=?', id);
  const memberPhoto = (path) => {
    if (path == null || path === '') return null;
    if (typeof path !== 'string' || !/^\/media\/[a-f0-9]{40}\.(png|jpg|webp)$/.test(path) || !one('SELECT id FROM media_uploads WHERE path=?', path)) throw bad('Foto inválida');
    return path;
  };
  const plan = (id) => one('SELECT * FROM plans WHERE id=?', id);
  const invoice = (id) => one('SELECT * FROM invoices WHERE id=?', id);
  const generateFor = (s, through) => { let count = 0; for (let i = 0; i < s.duration_months; i++) { const due = addMonths(s.start_date, i); if (due > through || due > s.end_date) break; count += Number(run('INSERT OR IGNORE INTO invoices(subscription_id,period_index,due_date,amount_cents) VALUES (?,?,?,?)', s.id, i, due, s.price_cents).changes); } return count; };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      if (!['GET','HEAD','OPTIONS'].includes(req.method)) res.on('finish', () => { if (res.statusCode >= 200 && res.statusCode < 300 && !/\/login$|\/logout$/.test(path)) publishLive(path); });
      if (!path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method)) throw bad('Método inválido', 405);
        if (path.startsWith('/media/')) { const file = readMedia(mediaDir,path); if (!file) throw bad('Mídia não encontrada',404); res.writeHead(200,{ 'Content-Type':file.type,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=86400' }); return res.end(req.method === 'HEAD' ? undefined : file.bytes); }
        const files = { '/': 'index.html', '/app.js': 'app.js', '/features-ui.js': 'features-ui.js', '/student-admin-ui.js': 'student-admin-ui.js', '/media-ui.js':'media-ui.js', '/style.css': 'style.css', '/tv': 'tv.html', '/tv.js': 'tv.js', '/tv.css': 'tv.css', '/aluno':'student.html', '/student.js':'student.js', '/student.css':'student.css', '/fonts/OpenSans.ttf': 'fonts/OpenSans.ttf' };
        const name = files[path]; if (!name) throw bad('Não encontrado', 404);
        const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' }[extname(name)];
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff' });
        return res.end(req.method === 'HEAD' ? undefined : readFileSync(join(root, 'public', name)));
      }
      if (!['GET', 'HEAD'].includes(req.method)) { const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) throw bad('Origem não permitida', 403); }
      const tvMatch = /^\/api\/tv\/([a-f0-9]{48})$/.exec(path);
      if (tvMatch && req.method === 'GET') return json(res, 200, getTvPlaylist(db, tvMatch[1], today()));
      const tvEventsMatch = /^\/api\/tv\/([a-f0-9]{48})\/events$/.exec(path);
      if (tvEventsMatch && req.method === 'GET') { getTvPlaylist(db, tvEventsMatch[1], today()); return subscribeLive(req,res,'tv'); }
      if (await handleStudentPublic({req,res,path,db,json,body,today:today(),hashPassword,verifyPassword,digest,subscribeLive})) return;
      if (path === '/api/login' && req.method === 'POST') {
        const input = await body(req); const user = one('SELECT * FROM admins WHERE email=?', emailValue(input.email));
        if (!user || !verifyPassword(String(input.password || ''), user.password_hash)) throw bad('Credenciais inválidas', 401);
        const token = randomBytes(32).toString('hex'); run('INSERT INTO sessions(token_hash,admin_id,expires_at) VALUES (?,?,?)', digest(token), user.id, Date.now() + 7 * 86400000);
        return json(res, 200, { email: user.email, display_name:user.display_name }, { 'Set-Cookie': cookie(token, 604800) });
      }
      const user = currentAdmin(req); if (!user) throw bad('Faça login para continuar', 401);
      if (path === '/api/events' && req.method === 'GET') return subscribeLive(req,res,'admin');
      if (path === '/api/me' && req.method === 'GET') return json(res, 200, user);
      if (path === '/api/logout' && req.method === 'POST') { const token = /(?:^|;\s*)heyfit_session=([^;]+)/.exec(req.headers.cookie || '')?.[1]; if (token) run('DELETE FROM sessions WHERE token_hash=?', digest(token)); return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
      if (path === '/api/media' && req.method === 'POST') return uploadMedia({req,res,db,body,json,mediaDir});
      if (path === '/api/dashboard' && req.method === 'GET') {
        const d = today(); const month = d.slice(0, 7);
        return json(res, 200, { activeMembers: one('SELECT COUNT(*) n FROM members WHERE active=1').n, activeSubscriptions: one('SELECT COUNT(*) n FROM subscriptions s JOIN members m ON m.id=s.member_id WHERE m.active=1 AND s.start_date<=? AND s.end_date>=?', d, d).n, overdueInvoices: one('SELECT COUNT(*) n FROM invoices WHERE paid_at IS NULL AND due_date<?', d).n, receivedCents: one('SELECT COALESCE(SUM(amount_cents),0) n FROM invoices WHERE paid_at LIKE ?', `${month}%`).n, checkinsToday: one('SELECT COUNT(*) n FROM checkins WHERE visit_date=?', d).n + one("SELECT COUNT(*) n FROM access_events WHERE person_type='member' AND direction='in' AND allowed=1 AND created_at>=?", new Date(Date.parse(`${d}T00:00:00-04:00`)).toISOString()).n, activeStaff: one('SELECT COUNT(*) n FROM staff WHERE active=1').n, weeklyClasses: one('SELECT COUNT(*) n FROM classes WHERE active=1').n, activeCampaigns: one('SELECT COUNT(*) n FROM campaigns WHERE active=1 AND start_date<=? AND end_date>=?', d, d).n });
      }
      if (path === '/api/members' && req.method === 'GET') return json(res, 200, all('SELECT * FROM members ORDER BY id DESC'));
      if (path === '/api/members' && req.method === 'POST') {
        const x = await body(req); const name = requiredText(x.name, 'Nome'); const email = emailValue(x.email); const phone = requiredText(x.phone, 'Telefone', 30);
        if (one('SELECT id FROM members WHERE email=?', email)) throw bad('E-mail já cadastrado', 409);
        const id = Number(run('INSERT INTO members(name,email,phone,photo_path) VALUES (?,?,?,?)', name, email, phone, memberPhoto(x.photo_path)).lastInsertRowid); return json(res, 201, member(id));
      }
      let match = /^\/api\/members\/(\d+)$/.exec(path);
      if (match && req.method === 'PATCH') { const id = positiveId(match[1]); if (!member(id)) throw bad('Aluno não encontrado', 404); const x = await body(req); const fields = []; const values = []; if ('name' in x) { fields.push('name=?'); values.push(requiredText(x.name, 'Nome')); } if ('email' in x) { const email = emailValue(x.email); if (one('SELECT id FROM members WHERE email=? AND id<>?', email, id)) throw bad('E-mail já cadastrado', 409); fields.push('email=?'); values.push(email); } if ('phone' in x) { fields.push('phone=?'); values.push(requiredText(x.phone, 'Telefone', 30)); } if ('photo_path' in x) { fields.push('photo_path=?'); values.push(memberPhoto(x.photo_path)); } if ('active' in x) { if (typeof x.active !== 'boolean') throw bad('Ativo deve ser booleano'); fields.push('active=?'); values.push(Number(x.active)); } if (!fields.length) throw bad('Nenhum campo enviado'); run(`UPDATE members SET ${fields.join(',')} WHERE id=?`, ...values, id); return json(res, 200, member(id)); }
      if (path === '/api/plans' && req.method === 'GET') return json(res, 200, all('SELECT * FROM plans ORDER BY id DESC'));
      if (path === '/api/plans' && req.method === 'POST') { const x = await body(req); const name = requiredText(x.name, 'Nome'); const price = Number(x.price_cents), duration = Number(x.duration_months); if (!Number.isSafeInteger(price) || price < 1) throw bad('Preço inválido'); if (!Number.isInteger(duration) || duration < 1 || duration > 36) throw bad('Duração deve ser de 1 a 36 meses'); const id = Number(run('INSERT INTO plans(name,price_cents,duration_months) VALUES (?,?,?)', name, price, duration).lastInsertRowid); return json(res, 201, plan(id)); }
      match = /^\/api\/plans\/(\d+)$/.exec(path);
      if (match && req.method === 'PATCH') { const id = positiveId(match[1]); if (!plan(id)) throw bad('Plano não encontrado', 404); const x = await body(req); const fields = [], values = []; if ('name' in x) { fields.push('name=?'); values.push(requiredText(x.name, 'Nome')); } if ('price_cents' in x) { const n = Number(x.price_cents); if (!Number.isSafeInteger(n) || n < 1) throw bad('Preço inválido'); fields.push('price_cents=?'); values.push(n); } if ('duration_months' in x) { const n = Number(x.duration_months); if (!Number.isInteger(n) || n < 1 || n > 36) throw bad('Duração inválida'); fields.push('duration_months=?'); values.push(n); } if ('active' in x) { if (typeof x.active !== 'boolean') throw bad('Ativo deve ser booleano'); fields.push('active=?'); values.push(Number(x.active)); } if (!fields.length) throw bad('Nenhum campo enviado'); run(`UPDATE plans SET ${fields.join(',')} WHERE id=?`, ...values, id); return json(res, 200, plan(id)); }
      if (path === '/api/subscriptions' && req.method === 'GET') return json(res, 200, all('SELECT s.*,m.name member_name,p.name plan_name FROM subscriptions s JOIN members m ON m.id=s.member_id JOIN plans p ON p.id=s.plan_id ORDER BY s.id DESC'));
      if (path === '/api/subscriptions' && req.method === 'POST') { const x = await body(req), m = member(positiveId(x.member_id)), p = plan(positiveId(x.plan_id)); if (!m || !p) throw bad('Aluno ou plano não encontrado', 404); if (!m.active || !p.active) throw bad('Aluno e plano precisam estar ativos', 409); if (!iso(x.start_date)) throw bad('Data inicial inválida'); const end = dayBefore(addMonths(x.start_date, p.duration_months)); if (one('SELECT id FROM subscriptions WHERE member_id=? AND start_date<=? AND end_date>=?', m.id, end, x.start_date)) throw bad('Matrícula sobreposta', 409); db.exec('BEGIN'); try { const id = Number(run('INSERT INTO subscriptions(member_id,plan_id,start_date,end_date,price_cents,duration_months) VALUES (?,?,?,?,?,?)', m.id, p.id, x.start_date, end, p.price_cents, p.duration_months).lastInsertRowid); const s = one('SELECT * FROM subscriptions WHERE id=?', id); generateFor(s, x.start_date); db.exec('COMMIT'); return json(res, 201, s); } catch (e) { db.exec('ROLLBACK'); throw e; } }
      if (path === '/api/billing/generate' && req.method === 'POST') { const d = today(); let created = 0; db.exec('BEGIN'); try { for (const s of all('SELECT * FROM subscriptions WHERE start_date<=?', d)) created += generateFor(s, d); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return json(res, 200, { created }); }
      if (path === '/api/invoices' && req.method === 'GET') return json(res, 200, all('SELECT i.*,m.name member_name,p.name plan_name FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id JOIN members m ON m.id=s.member_id JOIN plans p ON p.id=s.plan_id ORDER BY i.due_date DESC,i.id DESC'));
      match = /^\/api\/invoices\/(\d+)\/pay$/.exec(path);
      if (match && req.method === 'PATCH') { const id = positiveId(match[1]), i = invoice(id); if (!i) throw bad('Cobrança não encontrada', 404); if (i.paid_at) throw bad('Cobrança já paga', 409); run('UPDATE invoices SET paid_at=? WHERE id=?', new Date().toISOString(), id); return json(res, 200, invoice(id)); }
      if (path === '/api/checkins' && req.method === 'GET') return json(res, 200, all('SELECT c.*,m.name member_name FROM checkins c JOIN members m ON m.id=c.member_id ORDER BY c.id DESC LIMIT 100'));
      if (path === '/api/checkins' && req.method === 'POST') { const x = await body(req), id = positiveId(x.member_id), m = member(id), d = today(); if (!m) throw bad('Aluno não encontrado', 404); if (!m.active) throw bad('Aluno inativo', 409); const s = one('SELECT * FROM subscriptions WHERE member_id=? AND start_date<=? AND end_date>=? ORDER BY id DESC LIMIT 1', id, d, d); if (!s) throw bad('Aluno sem matrícula vigente', 409); if (one('SELECT i.id FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id WHERE s.member_id=? AND i.paid_at IS NULL AND i.due_date<?', id, d)) throw bad('Aluno com cobrança vencida', 409); if (one('SELECT id FROM checkins WHERE member_id=? AND visit_date=?', id, d)) throw bad('Entrada já registrada hoje', 409); const checkinId = Number(run('INSERT INTO checkins(member_id,visit_date) VALUES (?,?)', id, d).lastInsertRowid); return json(res, 201, one('SELECT * FROM checkins WHERE id=?', checkinId)); }
      if (await handleStudentAdmin({req,res,path,db,json,body,hashPassword,adminId:user.id})) return;
      if (await handleFeatures({ req, res, path, db, json, body, today: today() })) return;
      throw bad('Rota não encontrada', 404);
    } catch (e) { if (res.headersSent) { res.destroy(); console.error(e); return; } if (e.code?.startsWith('SQLITE_CONSTRAINT')) return json(res, 409, { error: 'Conflito de dados' }); json(res, e.status || 500, { error: e.status ? e.message : 'Erro interno' }); if (!e.status) console.error(e); }
  });
  return { server, db };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server } = createApp();
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log(`HeyFit em http://${host}:${port}`));
}
