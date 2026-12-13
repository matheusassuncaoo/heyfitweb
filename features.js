import { randomBytes } from 'node:crypto';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (value, label, max = 120) => {
  const result = String(value ?? '').trim();
  if (!result || result.length > max) throw fail(`${label} deve ter entre 1 e ${max} caracteres`);
  return result;
};
const id = (value) => {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw fail('ID inválido');
  return result;
};
const email = (value) => {
  const result = text(value, 'E-mail', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw fail('E-mail inválido');
  return result;
};
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
const time = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const boolean = (value) => { if (typeof value !== 'boolean') throw fail('Ativo deve ser booleano'); return Number(value); };
const localDate = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cuiaba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);

export function initFeatures(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('trainer','employee')),
      position TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS access_events (
      id INTEGER PRIMARY KEY, person_type TEXT NOT NULL CHECK(person_type IN ('member','staff')),
      person_id INTEGER NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('in','out')),
      method TEXT NOT NULL CHECK(method IN ('face_simulation','manual')),
      allowed INTEGER NOT NULL CHECK(allowed IN (0,1)), reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS access_person_idx ON access_events(person_type,person_id,id);
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, trainer_id INTEGER NOT NULL REFERENCES staff(id),
      day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
      start_time TEXT NOT NULL, end_time TEXT NOT NULL, room TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 1000),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL,
      start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 100),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS screens (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('mixed','ads','classes')),
      token TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
  `);
  if (!db.prepare('PRAGMA table_info(campaigns)').all().some(c => c.name === 'image_path')) db.exec('ALTER TABLE campaigns ADD COLUMN image_path TEXT');
}

export function getTvPlaylist(db, token, today) {
  const screen = db.prepare('SELECT id,name,mode FROM screens WHERE token=? AND active=1').get(token);
  if (!screen) throw fail('Tela não encontrada ou desativada', 404);
  const campaigns = screen.mode === 'classes' ? [] : db.prepare('SELECT id,title,message,image_path FROM campaigns WHERE active=1 AND start_date<=? AND end_date>=? ORDER BY priority DESC,id DESC').all(today, today);
  const classes = screen.mode === 'ads' ? [] : db.prepare("SELECT c.id,c.name,c.day_of_week,c.start_time,c.end_time,c.room,s.name trainer_name FROM classes c JOIN staff s ON s.id=c.trainer_id WHERE c.active=1 AND s.active=1 ORDER BY c.day_of_week,c.start_time,c.id").all();
  return { screen, campaigns, classes, updated_at: new Date().toISOString() };
}

export async function handleFeatures({ req, res, path, db, json, body, today }) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const done = (status, result) => { json(res, status, result); return true; };
  const campaignImage = (value) => { if (!value) return null; if (typeof value !== 'string' || !/^\/media\/[a-f0-9]{40}\.(png|jpg|webp|gif)$/.test(value) || !get('SELECT id FROM media_uploads WHERE path=?',value)) throw fail('Imagem inválida'); return value; };
  let match;

  if (path === '/api/staff' && req.method === 'GET') return done(200, all('SELECT * FROM staff ORDER BY id DESC'));
  if (path === '/api/staff' && req.method === 'POST') {
    const x = await body(req); const name = text(x.name, 'Nome'), mail = email(x.email);
    const phone = text(x.phone, 'Telefone', 30), position = text(x.position, 'Função', 80);
    if (!['trainer', 'employee'].includes(x.role)) throw fail('Tipo de profissional inválido');
    if (get('SELECT id FROM staff WHERE email=?', mail)) throw fail('E-mail já cadastrado', 409);
    const staffId = Number(run('INSERT INTO staff(name,email,phone,role,position) VALUES (?,?,?,?,?)', name, mail, phone, x.role, position).lastInsertRowid);
    return done(201, get('SELECT * FROM staff WHERE id=?', staffId));
  }
  match = /^\/api\/staff\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const staffId = id(match[1]); if (!get('SELECT id FROM staff WHERE id=?', staffId)) throw fail('Profissional não encontrado', 404);
    const x = await body(req), fields = [], values = [];
    if ('name' in x) { fields.push('name=?'); values.push(text(x.name, 'Nome')); }
    if ('email' in x) { const mail = email(x.email); if (get('SELECT id FROM staff WHERE email=? AND id<>?', mail, staffId)) throw fail('E-mail já cadastrado', 409); fields.push('email=?'); values.push(mail); }
    if ('phone' in x) { fields.push('phone=?'); values.push(text(x.phone, 'Telefone', 30)); }
    if ('position' in x) { fields.push('position=?'); values.push(text(x.position, 'Função', 80)); }
    if ('role' in x) { if (!['trainer','employee'].includes(x.role)) throw fail('Tipo inválido'); fields.push('role=?'); values.push(x.role); }
    if ('active' in x) { fields.push('active=?'); values.push(boolean(x.active)); }
    if (!fields.length) throw fail('Nenhum campo enviado');
    run(`UPDATE staff SET ${fields.join(',')} WHERE id=?`, ...values, staffId);
    if (x.active === false || x.role === 'employee') run('UPDATE classes SET active=0 WHERE trainer_id=?', staffId);
    return done(200, get('SELECT * FROM staff WHERE id=?', staffId));
  }

  if (path === '/api/access' && req.method === 'GET') {
    const events = all('SELECT * FROM access_events ORDER BY id DESC LIMIT 100').map(event => {
      const person = get(`SELECT name${event.person_type === 'member' ? ',photo_path' : ''} FROM ${event.person_type === 'member' ? 'members' : 'staff'} WHERE id=?`, event.person_id);
      const enrollment = event.person_type === 'member' ? get('SELECT id FROM subscriptions WHERE member_id=? ORDER BY id DESC LIMIT 1',event.person_id) : null;
      return { ...event, person_name:person?.name || 'Desconhecido', photo_path:person?.photo_path || null, registration_number:enrollment?.id || null };
    });
    return done(200, events);
  }
  if (path === '/api/access' && req.method === 'POST') {
    const x = await body(req); if (!['member','staff'].includes(x.person_type) || !['in','out'].includes(x.direction)) throw fail('Pessoa ou movimento inválido');
    const personId = id(x.person_id), table = x.person_type === 'member' ? 'members' : 'staff';
    const person = get(`SELECT * FROM ${table} WHERE id=?`, personId); if (!person) throw fail('Pessoa não encontrada', 404);
    const last = get('SELECT direction FROM access_events WHERE person_type=? AND person_id=? AND allowed=1 ORDER BY id DESC LIMIT 1', x.person_type, personId);
    let reason = 'Acesso liberado';
    if (x.direction === 'in') {
      if (last?.direction === 'in') reason = 'Pessoa já está dentro';
      else if (!person.active) reason = 'Cadastro inativo';
      else if (x.person_type === 'member') {
        const sub = get('SELECT id FROM subscriptions WHERE member_id=? AND start_date<=? AND end_date>=?', personId, today, today);
        if (!sub) reason = 'Aluno sem matrícula vigente';
        else if (get('SELECT i.id FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id WHERE s.member_id=? AND i.paid_at IS NULL AND i.due_date<? LIMIT 1', personId, today)) reason = 'Aluno com cobrança vencida';
      }
    } else if (last?.direction !== 'in') reason = 'Pessoa não está dentro';
    const allowed = reason === 'Acesso liberado';
    const eventId = Number(run('INSERT INTO access_events(person_type,person_id,direction,method,allowed,reason,created_at) VALUES (?,?,?,?,?,?,?)', x.person_type, personId, x.direction, 'face_simulation', Number(allowed), reason, new Date().toISOString()).lastInsertRowid);
    const enrollment = x.person_type === 'member' ? get('SELECT id FROM subscriptions WHERE member_id=? ORDER BY id DESC LIMIT 1',personId) : null;
    return done(200, { allowed, message: reason, person_name:person.name, photo_path:person.photo_path || null, registration_number:enrollment?.id || null, person_type:x.person_type, direction:x.direction, event: get('SELECT * FROM access_events WHERE id=?', eventId) });
  }
  if (path === '/api/timeclock' && req.method === 'GET') {
    const staff = all('SELECT id,name,role,position,active FROM staff ORDER BY name');
    const events = all("SELECT person_id,direction,created_at FROM access_events WHERE person_type='staff' AND allowed=1 ORDER BY id");
    return done(200, staff.map(person => {
      const own = events.filter(e => e.person_id === person.id), day = own.filter(e => localDate(new Date(e.created_at)) === today);
      let opened = null, minutes = 0;
      for (const event of day) {
        if (event.direction === 'in') opened = new Date(event.created_at);
        if (event.direction === 'out' && opened) { minutes += Math.max(0, Math.round((new Date(event.created_at) - opened) / 60000)); opened = null; }
      }
      return { ...person, inside: own.at(-1)?.direction === 'in', worked_minutes_today: minutes };
    }));
  }

  if (path === '/api/classes' && req.method === 'GET') return done(200, all('SELECT c.*,s.name trainer_name FROM classes c JOIN staff s ON s.id=c.trainer_id ORDER BY c.day_of_week,c.start_time,c.id'));
  if (path === '/api/classes' && req.method === 'POST') {
    const x = await body(req), name = text(x.name, 'Nome da aula'), room = text(x.room, 'Sala', 80);
    const trainerId = id(x.trainer_id), trainer = get('SELECT * FROM staff WHERE id=?', trainerId);
    if (!trainer || trainer.role !== 'trainer' || !trainer.active) throw fail('Professor ativo não encontrado', 409);
    const day = Number(x.day_of_week), capacity = Number(x.capacity);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw fail('Dia da semana inválido');
    if (!time(x.start_time) || !time(x.end_time) || x.start_time >= x.end_time) throw fail('Horário inválido');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) throw fail('Lotação inválida');
    if (get('SELECT id FROM classes WHERE active=1 AND day_of_week=? AND start_time<? AND end_time>? AND (trainer_id=? OR room=? COLLATE NOCASE) LIMIT 1', day, x.end_time, x.start_time, trainerId, room)) throw fail('Conflito de horário do professor ou sala', 409);
    const classId = Number(run('INSERT INTO classes(name,trainer_id,day_of_week,start_time,end_time,room,capacity) VALUES (?,?,?,?,?,?,?)', name, trainerId, day, x.start_time, x.end_time, room, capacity).lastInsertRowid);
    return done(201, get('SELECT * FROM classes WHERE id=?', classId));
  }
  match = /^\/api\/classes\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const classId = id(match[1]), old = get('SELECT * FROM classes WHERE id=?', classId); if (!old) throw fail('Aula não encontrada', 404);
    const x = await body(req), next = { ...old, ...x };
    if (Object.keys(x).some(k => !['name','trainer_id','day_of_week','start_time','end_time','room','capacity','active'].includes(k))) throw fail('Campo inválido');
    const trainerId = id(next.trainer_id), trainer = get('SELECT * FROM staff WHERE id=?', trainerId);
    if (!trainer || trainer.role !== 'trainer' || (!trainer.active && trainer.id !== old.trainer_id)) throw fail('Professor ativo não encontrado', 409);
    const day = Number(next.day_of_week), capacity = Number(next.capacity);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !time(next.start_time) || !time(next.end_time) || next.start_time >= next.end_time || !Number.isInteger(capacity) || capacity < 1 || capacity > 1000) throw fail('Dia, horário ou lotação inválidos');
    const active = 'active' in x ? boolean(x.active) : old.active;
    const room = text(next.room,'Sala',80);
    if (active && get('SELECT id FROM classes WHERE id<>? AND active=1 AND day_of_week=? AND start_time<? AND end_time>? AND (trainer_id=? OR room=? COLLATE NOCASE) LIMIT 1', classId, day, next.end_time, next.start_time, trainerId, room)) throw fail('Conflito de horário do professor ou sala', 409);
    run('UPDATE classes SET name=?,trainer_id=?,day_of_week=?,start_time=?,end_time=?,room=?,capacity=?,active=? WHERE id=?', text(next.name,'Nome da aula'), trainerId, day, next.start_time, next.end_time, room, capacity, active, classId);
    return done(200, get('SELECT * FROM classes WHERE id=?', classId));
  }

  if (path === '/api/campaigns' && req.method === 'GET') return done(200, all('SELECT * FROM campaigns ORDER BY priority DESC,id DESC'));
  if (path === '/api/campaigns' && req.method === 'POST') {
    const x = await body(req), title = text(x.title,'Título'), message = text(x.message,'Mensagem',500);
    if (!date(x.start_date) || !date(x.end_date) || x.start_date > x.end_date) throw fail('Período inválido');
    const priority = Number(x.priority ?? 0); if (!Number.isInteger(priority) || priority < 0 || priority > 100) throw fail('Prioridade inválida');
    const campaignId = Number(run('INSERT INTO campaigns(title,message,start_date,end_date,priority,image_path) VALUES (?,?,?,?,?,?)', title, message, x.start_date, x.end_date, priority,campaignImage(x.image_path)).lastInsertRowid);
    return done(201, get('SELECT * FROM campaigns WHERE id=?', campaignId));
  }
  match = /^\/api\/campaigns\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const campaignId = id(match[1]), old = get('SELECT * FROM campaigns WHERE id=?', campaignId); if (!old) throw fail('Campanha não encontrada', 404);
    const x = await body(req), next = { ...old, ...x };
    if (Object.keys(x).some(k => !['title','message','start_date','end_date','priority','active','image_path'].includes(k))) throw fail('Campo inválido');
    if (!date(next.start_date) || !date(next.end_date) || next.start_date > next.end_date) throw fail('Período inválido');
    const priority = Number(next.priority); if (!Number.isInteger(priority) || priority < 0 || priority > 100) throw fail('Prioridade inválida');
    run('UPDATE campaigns SET title=?,message=?,start_date=?,end_date=?,priority=?,active=?,image_path=? WHERE id=?', text(next.title,'Título'), text(next.message,'Mensagem',500), next.start_date, next.end_date, priority, 'active' in x ? boolean(x.active) : old.active,campaignImage(next.image_path), campaignId);
    return done(200, get('SELECT * FROM campaigns WHERE id=?', campaignId));
  }

  if (path === '/api/screens' && req.method === 'GET') return done(200, all('SELECT * FROM screens ORDER BY id DESC'));
  if (path === '/api/screens' && req.method === 'POST') {
    const x = await body(req), name = text(x.name,'Nome da TV',80);
    if (!['mixed','ads','classes'].includes(x.mode)) throw fail('Modo inválido');
    const token = randomBytes(24).toString('hex');
    const screenId = Number(run('INSERT INTO screens(name,mode,token) VALUES (?,?,?)', name, x.mode, token).lastInsertRowid);
    return done(201, get('SELECT * FROM screens WHERE id=?', screenId));
  }
  match = /^\/api\/screens\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const screenId = id(match[1]), old = get('SELECT * FROM screens WHERE id=?', screenId); if (!old) throw fail('TV não encontrada', 404);
    const x = await body(req), fields = [], values = [];
    if ('name' in x) { fields.push('name=?'); values.push(text(x.name,'Nome da TV',80)); }
    if ('mode' in x) { if (!['mixed','ads','classes'].includes(x.mode)) throw fail('Modo inválido'); fields.push('mode=?'); values.push(x.mode); }
    if ('active' in x) { fields.push('active=?'); values.push(boolean(x.active)); }
    if (!fields.length) throw fail('Nenhum campo enviado');
    run(`UPDATE screens SET ${fields.join(',')} WHERE id=?`, ...values, screenId);
    return done(200, get('SELECT * FROM screens WHERE id=?', screenId));
  }
  return false;
}
