import { createApp } from '../server.js';
import { randomBytes, scryptSync, createHash } from 'node:crypto';
import { copyFileSync, readFileSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';

if (process.env.DEMO_SEED !== '1' || basename(process.env.DB_PATH || '') !== 'demo.sqlite') {
  throw new Error('Use DEMO_SEED=1 e DB_PATH terminando em demo.sqlite para evitar dados de exemplo em produção.');
}
const mediaDir = process.env.MEDIA_DIR || join(process.cwd(),'data','media');
const { db } = createApp({ adminName:'Matheus Assunção', mediaDir });
const get = (sql,...args) => db.prepare(sql).get(...args);
const run = (sql,...args) => db.prepare(sql).run(...args);
const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const day = new Date(`${today}T12:00:00Z`).getUTCDay();
const [year,month] = today.split('-').map(Number);
const endDate = new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);

let trainer = get('SELECT id FROM staff WHERE email=?','lia.demo@example.com');
if (!trainer) { const id=Number(run("INSERT INTO staff(name,email,phone,role,position) VALUES ('Lia Oliveira','lia.demo@example.com','65999990000','trainer','Dança e musculação')").lastInsertRowid); trainer={id}; }
let member = get('SELECT id FROM members WHERE email=?','camila.demo@heyfit.local');
if (!member) { const id=Number(run("INSERT INTO members(name,email,phone) VALUES ('Camila Demo','camila.demo@heyfit.local','65000000000')").lastInsertRowid); member={id}; }
let plan = get('SELECT id FROM plans WHERE name=?','Plano Demo');
if (!plan) { const id=Number(run("INSERT INTO plans(name,price_cents,duration_months) VALUES ('Plano Demo',12900,1)").lastInsertRowid); plan={id}; }
let subscription = get('SELECT id FROM subscriptions WHERE member_id=? AND start_date<=? AND end_date>=?',member.id,today,today);
if (!subscription) {
  const id=Number(run('INSERT INTO subscriptions(member_id,plan_id,start_date,end_date,price_cents,duration_months) VALUES (?,?,?,?,12900,1)',member.id,plan.id,today,endDate).lastInsertRowid);
  run('INSERT INTO invoices(subscription_id,period_index,due_date,amount_cents) VALUES (?,0,?,12900)',id,today);
}
if (!get('SELECT member_id FROM student_accounts WHERE member_id=?',member.id)) {
  const salt=randomBytes(16).toString('hex'); const hash=scryptSync('aluno-demo-2026',salt,64).toString('hex');
  run('INSERT INTO student_accounts(member_id,password_hash) VALUES (?,?)',member.id,`${salt}:${hash}`);
}
let lesson = get('SELECT id FROM classes WHERE name=? AND day_of_week=?','Dança de lambadão',1);
if (!lesson) { const id=Number(run("INSERT INTO classes(name,trainer_id,day_of_week,start_time,end_time,room,capacity) VALUES ('Dança de lambadão',?,1,'18:00','19:00','Sala Ritmos',20)",trainer.id).lastInsertRowid); lesson={id}; }
run('UPDATE classes SET active=1,trainer_id=? WHERE id=?',trainer.id,lesson.id);
let exercise = get('SELECT id FROM exercises WHERE name=?','Leg press 45°');
if (!exercise) { const id=Number(run('INSERT INTO exercises(name,machine,muscles,instructions) VALUES (?,?,?,?)','Leg press 45°','Máquina leg press','Quadríceps e glúteos','Ajuste o banco, mantenha os pés apoiados e mova a plataforma com controle. Peça ao professor orientação sobre carga e amplitude.').lastInsertRowid); exercise={id}; }
let exercise2 = get('SELECT id FROM exercises WHERE name=?','Cadeira extensora');
if (!exercise2) { const id=Number(run('INSERT INTO exercises(name,machine,muscles,instructions) VALUES (?,?,?,?)','Cadeira extensora','Máquina extensora','Quadríceps','Ajuste o assento e o apoio das pernas. Estenda os joelhos de modo controlado, sem impulso, seguindo a orientação do professor.').lastInsertRowid); exercise2={id}; }
if (!get('SELECT id FROM workouts WHERE member_id=? AND title=?',member.id,'Treino de pernas A')) {
  const id=Number(run('INSERT INTO workouts(member_id,trainer_id,title,focus,day_of_week) VALUES (?, ?, ?, ?, ?)',member.id,trainer.id,'Treino de pernas A','pernas',day).lastInsertRowid);
  run('INSERT INTO workout_items(workout_id,exercise_id,position,sets,reps,rest_seconds) VALUES (?,?,1,3,?,60)',id,exercise.id,'12');
  run('INSERT INTO workout_items(workout_id,exercise_id,position,sets,reps,rest_seconds) VALUES (?,?,2,3,?,60)',id,exercise2.id,'12');
}
const bannerSource=join(process.cwd(),'public','demo','lambada-banner.png');
const banner=readFileSync(bannerSource), name=`${createHash('sha256').update(banner).digest('hex').slice(0,40)}.png`;
const mediaPath=`/media/${name}`;
if (!existsSync(join(mediaDir,name))) copyFileSync(bannerSource,join(mediaDir,name));
run('INSERT OR IGNORE INTO media_uploads(path,mime,license,attribution) VALUES (?,?,?,?)',mediaPath,'image/png','cc0','Arte original HeyFit · CC0');
const avatarSource=join(process.cwd(),'public','demo','camila-avatar.png');
const avatar=readFileSync(avatarSource), avatarName=`${createHash('sha256').update(avatar).digest('hex').slice(0,40)}.png`;
const avatarPath=`/media/${avatarName}`;
if (!existsSync(join(mediaDir,avatarName))) copyFileSync(avatarSource,join(mediaDir,avatarName));
run('INSERT OR IGNORE INTO media_uploads(path,mime,license,attribution) VALUES (?,?,?,?)',avatarPath,'image/png','cc0','Camila fictícia · arte original HeyFit CC0');
run('UPDATE members SET photo_path=? WHERE id=?',avatarPath,member.id);
let campaign = get('SELECT id FROM campaigns WHERE title=?','Lambadão na segunda');
const endCampaign = new Date(Date.parse(`${today}T12:00:00Z`)+365*86400000).toISOString().slice(0,10);
if (!campaign) { const id=Number(run('INSERT INTO campaigns(title,message,start_date,end_date,priority,image_path) VALUES (?,?,?,?,?,?)','Lambadão na segunda','Toda segunda, às 18h, venha dançar com a professora Lia!',today,endCampaign,10,mediaPath).lastInsertRowid); campaign={id}; }
else run('UPDATE campaigns SET image_path=?,end_date=? WHERE id=?',mediaPath,endCampaign,campaign.id);
if (!get('SELECT id FROM screens WHERE name=?','TV Recepção · demonstração')) run('INSERT INTO screens(name,mode,token) VALUES (?,?,?)','TV Recepção · demonstração','mixed',randomBytes(24).toString('hex'));
if (!get('SELECT id FROM health_metrics WHERE member_id=? AND month=?',member.id,today.slice(0,7))) run('INSERT INTO health_metrics(member_id,month,weight_kg,height_cm,bmi) VALUES (?,?,?,?,?)',member.id,today.slice(0,7),70,170,24.2);
console.log('Demonstração pronta. Admin: configuração ADMIN_EMAIL/ADMIN_PASSWORD. Aluna: camila.demo@heyfit.local / aluno-demo-2026');
db.close();
