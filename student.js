import { randomBytes } from 'node:crypto';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const clean = (value, label, max = 120) => { const v = String(value ?? '').trim(); if (!v || v.length > max) throw fail(`${label} inválido`); return v; };
const positive = (value) => { const n = Number(value); if (!Number.isSafeInteger(n) || n < 1) throw fail('ID inválido'); return n; };
const localDate = (value) => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
const dateValid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10) === value;
const email = (value) => { const v = clean(value,'E-mail',254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw fail('E-mail inválido'); return v; };
const mediaPath = (db, path) => { if (!path) return null; if (typeof path !== 'string' || !/^\/media\/[a-f0-9]{40}\.(png|jpg|webp|gif)$/.test(path) || !db.prepare('SELECT id FROM media_uploads WHERE path=?').get(path)) throw fail('Mídia inválida'); return path; };
const studentCookie = (token, maxAge) => `heyfit_student=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

export function initStudent(db, adminName) {
  const columns = db.prepare('PRAGMA table_info(admins)').all();
  if (!columns.some(c => c.name === 'display_name')) db.exec("ALTER TABLE admins ADD COLUMN display_name TEXT NOT NULL DEFAULT 'Administrador'");
  if (adminName) db.prepare("UPDATE admins SET display_name=? WHERE display_name='Administrador'").run(clean(adminName,'Nome',120));
  db.exec(`
    CREATE TABLE IF NOT EXISTS student_accounts (member_id INTEGER PRIMARY KEY REFERENCES members(id), password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS student_sessions (token_hash TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL, machine TEXT NOT NULL, muscles TEXT NOT NULL, instructions TEXT NOT NULL, media_path TEXT, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)));
    CREATE TABLE IF NOT EXISTS workouts (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), trainer_id INTEGER REFERENCES staff(id), title TEXT NOT NULL, focus TEXT NOT NULL, day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS workout_items (id INTEGER PRIMARY KEY, workout_id INTEGER NOT NULL REFERENCES workouts(id), exercise_id INTEGER NOT NULL REFERENCES exercises(id), position INTEGER NOT NULL, sets INTEGER NOT NULL CHECK(sets BETWEEN 1 AND 10), reps TEXT NOT NULL, rest_seconds INTEGER NOT NULL CHECK(rest_seconds BETWEEN 0 AND 600), UNIQUE(workout_id,position));
    CREATE TABLE IF NOT EXISTS workout_completions (id INTEGER PRIMARY KEY, workout_id INTEGER NOT NULL REFERENCES workouts(id), member_id INTEGER NOT NULL REFERENCES members(id), completed_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(workout_id,member_id,completed_date));
    CREATE TABLE IF NOT EXISTS class_reservations (id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id), member_id INTEGER NOT NULL REFERENCES members(id), class_date TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('booked','canceled')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(class_id,member_id,class_date));
    CREATE TABLE IF NOT EXISTS point_ledger (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), points INTEGER NOT NULL, reason TEXT NOT NULL, source_type TEXT NOT NULL, source_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(member_id,source_type,source_id));
    CREATE TABLE IF NOT EXISTS reward_requests (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), points_used INTEGER NOT NULL, discount_cents INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TEXT);
    CREATE TABLE IF NOT EXISTS health_metrics (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), month TEXT NOT NULL, weight_kg REAL NOT NULL, height_cm REAL NOT NULL, bmi REAL NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(member_id,month));
    CREATE TABLE IF NOT EXISTS student_feedback (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), focus TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  `);
}

function workoutDetails(db, memberId = null) {
  const workouts = db.prepare(`SELECT w.*,m.name member_name,s.name trainer_name FROM workouts w JOIN members m ON m.id=w.member_id LEFT JOIN staff s ON s.id=w.trainer_id ${memberId ? 'WHERE w.member_id=?' : ''} ORDER BY w.day_of_week,w.id DESC`).all(...(memberId ? [memberId] : []));
  const getItems = db.prepare('SELECT wi.*,e.name,e.machine,e.muscles,e.instructions,e.media_path FROM workout_items wi JOIN exercises e ON e.id=wi.exercise_id WHERE wi.workout_id=? ORDER BY wi.position');
  return workouts.map(w => ({ ...w, items:getItems.all(w.id) }));
}

function studentFromCookie(db, req, digest) {
  const token = /(?:^|;\s*)heyfit_student=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  return db.prepare('SELECT m.id,m.name,m.email,m.active FROM student_sessions s JOIN members m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>?').get(digest(token),Date.now()) || null;
}

export async function handleStudentPublic({ req, res, path, db, json, body, today, hashPassword, verifyPassword, digest, subscribeLive }) {
  if (!path.startsWith('/api/student/')) return false;
  const get = (sql,...args) => db.prepare(sql).get(...args), all = (sql,...args) => db.prepare(sql).all(...args), run = (sql,...args) => db.prepare(sql).run(...args);
  const done = (status,result,headers={}) => { json(res,status,result,headers); return true; };
  if (path === '/api/student/login' && req.method === 'POST') {
    const input = await body(req);
    const account = get('SELECT a.password_hash,m.id,m.name,m.email,m.active FROM student_accounts a JOIN members m ON m.id=a.member_id WHERE m.email=?', email(input.email));
    if (!account || !account.active || !verifyPassword(String(input.password || ''),account.password_hash)) throw fail('Credenciais inválidas',401);
    const token = randomBytes(32).toString('hex');
    run('INSERT INTO student_sessions(token_hash,member_id,expires_at) VALUES (?,?,?)',digest(token),account.id,Date.now()+7*86400000);
    return done(200,{id:account.id,name:account.name,email:account.email},{'Set-Cookie':studentCookie(token,604800)});
  }
  const student = studentFromCookie(db,req,digest);
  if (!student || !student.active) throw fail('Entre como aluno para continuar',401);
  if (path === '/api/student/events' && req.method === 'GET') { subscribeLive(req,res,'student'); return true; }
  if (path === '/api/student/logout' && req.method === 'POST') {
    const token = /(?:^|;\s*)heyfit_student=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    if (token) run('DELETE FROM student_sessions WHERE token_hash=?',digest(token));
    return done(200,{ok:true},{'Set-Cookie':studentCookie('',0)});
  }
  if (path === '/api/student/me' && req.method === 'GET') return done(200,student);
  if (path === '/api/student/home' && req.method === 'GET') {
    const membership = get('SELECT s.start_date,s.end_date,p.name plan_name,s.price_cents FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.member_id=? AND s.start_date<=? AND s.end_date>=? ORDER BY s.id DESC LIMIT 1',student.id,today,today) || null;
    const workouts = workoutDetails(db,student.id).filter(w => w.active);
    const completions = all('SELECT workout_id,completed_date FROM workout_completions WHERE member_id=? ORDER BY id DESC LIMIT 60',student.id);
    const classes = all('SELECT c.*,s.name trainer_name FROM classes c JOIN staff s ON s.id=c.trainer_id WHERE c.active=1 AND s.active=1 ORDER BY c.day_of_week,c.start_time');
    const upcoming = [];
    for (let offset=0;offset<14;offset++) {
      const date = new Date(Date.parse(`${today}T12:00:00Z`)+offset*86400000).toISOString().slice(0,10);
      const day = new Date(`${date}T12:00:00Z`).getUTCDay();
      for (const c of classes.filter(item => item.day_of_week === day)) {
        const booked = get("SELECT COUNT(*) n FROM class_reservations WHERE class_id=? AND class_date=? AND status='booked'",c.id,date).n;
        const mine = get('SELECT status FROM class_reservations WHERE class_id=? AND class_date=? AND member_id=?',c.id,date,student.id)?.status === 'booked';
        upcoming.push({ ...c, date, booked, mine, available:Math.max(0,c.capacity-booked) });
      }
    }
    const points = get('SELECT COALESCE(SUM(points),0) n FROM point_ledger WHERE member_id=?',student.id).n;
    const measurements = all('SELECT month,weight_kg,height_cm,bmi FROM health_metrics WHERE member_id=? ORDER BY month DESC LIMIT 12',student.id);
    const feedback = all('SELECT id,rating,focus,note,created_at FROM student_feedback WHERE member_id=? ORDER BY id DESC LIMIT 10',student.id);
    const rewards = all('SELECT id,points_used,discount_cents,status,created_at FROM reward_requests WHERE member_id=? ORDER BY id DESC',student.id);
    const preferred = feedback[0]?.focus;
    const suggestions = preferred ? workouts.filter(w => w.focus.toLowerCase().includes(preferred.toLowerCase())).map(w => ({id:w.id,title:w.title,focus:w.focus})) : [];
    return done(200,{student,membership,workouts,completions,classes:upcoming,points,measurements,feedback,rewards,suggestions,today});
  }
  let match = /^\/api\/student\/classes\/(\d+)\/(book|cancel)$/.exec(path);
  if (match && req.method === 'POST') {
    const classId = positive(match[1]), action = match[2], input = await body(req), classDate = input.date;
    if (!dateValid(classDate)) throw fail('Data inválida');
    const max = new Date(Date.parse(`${today}T12:00:00Z`)+13*86400000).toISOString().slice(0,10);
    if (classDate < today || classDate > max) throw fail('Reserve apenas aulas dos próximos 14 dias');
    const c = get('SELECT c.* FROM classes c JOIN staff s ON s.id=c.trainer_id WHERE c.id=? AND c.active=1 AND s.active=1',classId);
    if (!c || new Date(`${classDate}T12:00:00Z`).getUTCDay() !== c.day_of_week) throw fail('Aula indisponível',404);
    const existing = get('SELECT * FROM class_reservations WHERE class_id=? AND member_id=? AND class_date=?',classId,student.id,classDate);
    if (action === 'cancel') { if (!existing || existing.status !== 'booked') throw fail('Reserva não encontrada',404); run("UPDATE class_reservations SET status='canceled' WHERE id=?",existing.id); return done(200,{status:'canceled'}); }
    if (existing?.status === 'booked') throw fail('Você já reservou esta aula',409);
    const membership = get('SELECT id FROM subscriptions WHERE member_id=? AND start_date<=? AND end_date>=?',student.id,classDate,classDate);
    if (!membership) throw fail('Matrícula não cobre a data da aula',409);
    db.exec('BEGIN IMMEDIATE');
    try {
      const booked = get("SELECT COUNT(*) n FROM class_reservations WHERE class_id=? AND class_date=? AND status='booked'",classId,classDate).n;
      if (booked >= c.capacity) throw fail('Aula lotada',409);
      if (existing) run("UPDATE class_reservations SET status='booked' WHERE id=?",existing.id);
      else run("INSERT INTO class_reservations(class_id,member_id,class_date,status) VALUES (?,?,?,'booked')",classId,student.id,classDate);
      db.exec('COMMIT'); return done(200,{status:'booked'});
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  match = /^\/api\/student\/workouts\/(\d+)\/complete$/.exec(path);
  if (match && req.method === 'POST') {
    const workoutId = positive(match[1]), workout = get('SELECT * FROM workouts WHERE id=? AND member_id=? AND active=1',workoutId,student.id);
    if (!workout) throw fail('Treino não encontrado',404);
    if (new Date(`${today}T12:00:00Z`).getUTCDay() !== workout.day_of_week) throw fail('Treino programado para outro dia',409);
    if (get('SELECT id FROM workout_completions WHERE workout_id=? AND member_id=? AND completed_date=?',workoutId,student.id,today)) throw fail('Treino já concluído hoje',409);
    db.exec('BEGIN');
    try {
      const completionId = Number(run('INSERT INTO workout_completions(workout_id,member_id,completed_date) VALUES (?,?,?)',workoutId,student.id,today).lastInsertRowid);
      run("INSERT INTO point_ledger(member_id,points,reason,source_type,source_id) VALUES (?,?,?,?,?)",student.id,10,'Treino concluído','workout',completionId);
      db.exec('COMMIT'); return done(201,{completed_date:today,points:10});
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  if (path === '/api/student/measurements' && req.method === 'POST') {
    const input = await body(req), weight = Number(input.weight_kg), height = Number(input.height_cm);
    if (!Number.isFinite(weight) || weight < 20 || weight > 500 || !Number.isFinite(height) || height < 100 || height > 250) throw fail('Peso ou altura fora do intervalo aceito');
    const month = today.slice(0,7), bmi = Math.round(weight/((height/100)**2)*10)/10;
    run('INSERT INTO health_metrics(member_id,month,weight_kg,height_cm,bmi) VALUES (?,?,?,?,?) ON CONFLICT(member_id,month) DO UPDATE SET weight_kg=excluded.weight_kg,height_cm=excluded.height_cm,bmi=excluded.bmi',student.id,month,weight,height,bmi);
    return done(200,{month,weight_kg:weight,height_cm:height,bmi});
  }
  if (path === '/api/student/feedback' && req.method === 'POST') {
    const input = await body(req), rating = Number(input.rating), focus = clean(input.focus,'Foco',50), note = String(input.note ?? '').trim().slice(0,500);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail('Nota deve ser de 1 a 5');
    const feedbackId = Number(run('INSERT INTO student_feedback(member_id,rating,focus,note) VALUES (?,?,?,?)',student.id,rating,focus,note).lastInsertRowid);
    return done(201,{id:feedbackId,rating,focus,note});
  }
  if (path === '/api/student/rewards/request' && req.method === 'POST') {
    const balance = get('SELECT COALESCE(SUM(points),0) n FROM point_ledger WHERE member_id=?',student.id).n;
    if (balance < 100) throw fail('Você precisa de 100 pontos',409);
    db.exec('BEGIN IMMEDIATE');
    try {
      const rewardId = Number(run("INSERT INTO reward_requests(member_id,points_used,discount_cents,status) VALUES (?,100,1000,'pending')",student.id).lastInsertRowid);
      run("INSERT INTO point_ledger(member_id,points,reason,source_type,source_id) VALUES (?,-100,'Desconto solicitado','reward',?)",student.id,rewardId);
      db.exec('COMMIT'); return done(201,{id:rewardId,status:'pending',points_used:100,discount_cents:1000});
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  throw fail('Rota do aluno não encontrada',404);
}

export async function handleStudentAdmin({ req, res, path, db, json, body, hashPassword, adminId }) {
  const get = (sql,...args) => db.prepare(sql).get(...args), all = (sql,...args) => db.prepare(sql).all(...args), run = (sql,...args) => db.prepare(sql).run(...args);
  const done = (status,result) => { json(res,status,result); return true; };
  if (path === '/api/profile' && req.method === 'GET') return done(200,get('SELECT id,email,display_name FROM admins WHERE id=?',adminId));
  if (path === '/api/profile' && req.method === 'PATCH') { const input = await body(req); run('UPDATE admins SET display_name=? WHERE id=?',clean(input.display_name,'Nome',120),adminId); return done(200,get('SELECT id,email,display_name FROM admins WHERE id=?',adminId)); }
  if (path === '/api/profiles' && req.method === 'GET') return done(200,all('SELECT m.id,m.name,m.email,m.active,CASE WHEN a.member_id IS NULL THEN 0 ELSE 1 END has_login FROM members m LEFT JOIN student_accounts a ON a.member_id=m.id ORDER BY m.id DESC'));
  if (path === '/api/profiles/students' && req.method === 'POST') {
    const input = await body(req), memberId = positive(input.member_id), password = String(input.password ?? '');
    if (!get('SELECT id FROM members WHERE id=?',memberId)) throw fail('Aluno não encontrado',404);
    if (password.length < 12 || password.length > 200) throw fail('Senha deve ter 12 a 200 caracteres');
    run('INSERT INTO student_accounts(member_id,password_hash) VALUES (?,?) ON CONFLICT(member_id) DO UPDATE SET password_hash=excluded.password_hash',memberId,hashPassword(password));
    run('DELETE FROM student_sessions WHERE member_id=?',memberId);
    return done(200,{member_id:memberId,has_login:true});
  }
  if (path === '/api/exercises' && req.method === 'GET') return done(200,all('SELECT * FROM exercises ORDER BY id DESC'));
  if (path === '/api/exercises' && req.method === 'POST') {
    const input = await body(req), name = clean(input.name,'Exercício'), machine = clean(input.machine,'Máquina/equipamento'), muscles = clean(input.muscles,'Músculos',200), instructions = clean(input.instructions,'Instruções',1000);
    const pathValue = mediaPath(db,input.media_path);
    const exerciseId = Number(run('INSERT INTO exercises(name,machine,muscles,instructions,media_path) VALUES (?,?,?,?,?)',name,machine,muscles,instructions,pathValue).lastInsertRowid);
    return done(201,get('SELECT * FROM exercises WHERE id=?',exerciseId));
  }
  let match = /^\/api\/exercises\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const exerciseId = positive(match[1]), old = get('SELECT * FROM exercises WHERE id=?',exerciseId); if (!old) throw fail('Exercício não encontrado',404);
    const input = await body(req), next = { ...old,...input };
    const active = 'active' in input ? (typeof input.active === 'boolean' ? Number(input.active) : (() => { throw fail('Ativo inválido'); })()) : old.active;
    run('UPDATE exercises SET name=?,machine=?,muscles=?,instructions=?,media_path=?,active=? WHERE id=?',clean(next.name,'Exercício'),clean(next.machine,'Máquina/equipamento'),clean(next.muscles,'Músculos',200),clean(next.instructions,'Instruções',1000),mediaPath(db,next.media_path),active,exerciseId);
    return done(200,get('SELECT * FROM exercises WHERE id=?',exerciseId));
  }
  if (path === '/api/workouts' && req.method === 'GET') return done(200,workoutDetails(db));
  if (path === '/api/workouts' && req.method === 'POST') {
    const input = await body(req), memberId = positive(input.member_id), member = get('SELECT * FROM members WHERE id=?',memberId);
    if (!member || !member.active) throw fail('Aluno ativo não encontrado',409);
    const trainerId = input.trainer_id ? positive(input.trainer_id) : null;
    if (trainerId && !get("SELECT id FROM staff WHERE id=? AND role='trainer' AND active=1",trainerId)) throw fail('Professor ativo não encontrado',409);
    const day = Number(input.day_of_week); if (!Number.isInteger(day) || day < 0 || day > 6) throw fail('Dia inválido');
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 30) throw fail('Inclua de 1 a 30 exercícios');
    const items = input.items.map((item,index) => {
      const exerciseId = positive(item.exercise_id), sets = Number(item.sets), rest = Number(item.rest_seconds), reps = clean(item.reps,'Repetições',30);
      if (!get('SELECT id FROM exercises WHERE id=? AND active=1',exerciseId)) throw fail(`Exercício ${index+1} indisponível`,409);
      if (!Number.isInteger(sets) || sets < 1 || sets > 10 || !Number.isInteger(rest) || rest < 0 || rest > 600) throw fail('Séries ou descanso inválidos');
      return { exerciseId,sets,reps,rest };
    });
    db.exec('BEGIN');
    try {
      const workoutId = Number(run('INSERT INTO workouts(member_id,trainer_id,title,focus,day_of_week) VALUES (?,?,?,?,?)',memberId,trainerId,clean(input.title,'Título'),clean(input.focus,'Foco',80),day).lastInsertRowid);
      items.forEach((item,index) => run('INSERT INTO workout_items(workout_id,exercise_id,position,sets,reps,rest_seconds) VALUES (?,?,?,?,?,?)',workoutId,item.exerciseId,index+1,item.sets,item.reps,item.rest));
      db.exec('COMMIT'); return done(201,workoutDetails(db).find(w => w.id === workoutId));
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  match = /^\/api\/workouts\/(\d+)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const workoutId = positive(match[1]), old = get('SELECT * FROM workouts WHERE id=?',workoutId); if (!old) throw fail('Treino não encontrado',404);
    const input = await body(req), fields = [],values = [];
    if ('active' in input) { if (typeof input.active !== 'boolean') throw fail('Ativo inválido'); fields.push('active=?'); values.push(Number(input.active)); }
    if ('title' in input) { fields.push('title=?'); values.push(clean(input.title,'Título')); }
    if ('focus' in input) { fields.push('focus=?'); values.push(clean(input.focus,'Foco',80)); }
    if ('day_of_week' in input) { const day = Number(input.day_of_week); if (!Number.isInteger(day) || day < 0 || day > 6) throw fail('Dia inválido'); fields.push('day_of_week=?'); values.push(day); }
    if (!fields.length) throw fail('Nenhum campo enviado');
    run(`UPDATE workouts SET ${fields.join(',')} WHERE id=?`,...values,workoutId);
    return done(200,workoutDetails(db).find(w => w.id === workoutId));
  }
  if (path === '/api/student-feedback' && req.method === 'GET') return done(200,all('SELECT f.*,m.name member_name FROM student_feedback f JOIN members m ON m.id=f.member_id ORDER BY f.id DESC LIMIT 100'));
  if (path === '/api/reward-requests' && req.method === 'GET') return done(200,all('SELECT r.*,m.name member_name FROM reward_requests r JOIN members m ON m.id=r.member_id ORDER BY r.id DESC'));
  match = /^\/api\/reward-requests\/(\d+)\/(approve|reject)$/.exec(path);
  if (match && req.method === 'PATCH') {
    const rewardId = positive(match[1]), action = match[2], request = get('SELECT * FROM reward_requests WHERE id=?',rewardId);
    if (!request) throw fail('Solicitação não encontrada',404);
    if (request.status !== 'pending') throw fail('Solicitação já decidida',409);
    db.exec('BEGIN');
    try {
      run('UPDATE reward_requests SET status=?,decided_at=? WHERE id=?',action === 'approve' ? 'approved' : 'rejected',new Date().toISOString(),rewardId);
      if (action === 'reject') run("INSERT INTO point_ledger(member_id,points,reason,source_type,source_id) VALUES (?,?,?,?,?)",request.member_id,request.points_used,'Desconto recusado — pontos devolvidos','refund',rewardId);
      db.exec('COMMIT'); return done(200,get('SELECT * FROM reward_requests WHERE id=?',rewardId));
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  return false;
}
