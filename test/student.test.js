import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createApp } from '../server.js';

test('portal separa alunos, limita vagas e pontos e serve mídia licenciada', async () => {
  const mediaDir = mkdtempSync(join(tmpdir(),'heyfit-media-'));
  const { server,db } = createApp({dbPath:':memory:',mediaDir,adminEmail:'admin@example.com',adminPassword:'senha-segura-123',adminName:'Matheus Assunção'});
  server.listen(0); await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  let adminCookie='',studentCookie='',otherCookie='';
  async function call(path,method='GET',data,who='admin') {
    const cookie = who==='admin'?adminCookie:who==='student'?studentCookie:who==='other'?otherCookie:'';
    const response=await fetch(`${base}/api${path}`,{method,headers:{...(cookie?{cookie}:{}),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
    const newCookie=response.headers.get('set-cookie')?.split(';')[0];
    if (newCookie) { if (who==='admin') adminCookie=newCookie; if (who==='student') studentCookie=newCookie; if (who==='other') otherCookie=newCookie; }
    return {status:response.status,body:await response.json()};
  }
  try {
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const day=new Date(`${today}T12:00:00Z`).getUTCDay();
    assert.equal((await call('/student/home','GET',undefined,'student')).status,401);
    await call('/login','POST',{email:'admin@example.com',password:'senha-segura-123'});
    assert.equal((await call('/profile')).body.display_name,'Matheus Assunção');
    const members=[];
    for (const [name,email] of [['Ana','ana@example.com'],['Bia','bia@example.com']]) members.push((await call('/members','POST',{name,email,phone:'65'})).body);
    const plan=(await call('/plans','POST',{name:'Mensal',price_cents:9900,duration_months:1})).body;
    for (const member of members) await call('/subscriptions','POST',{member_id:member.id,plan_id:plan.id,start_date:today});
    const trainer=(await call('/staff','POST',{name:'Lia',email:'lia@example.com',phone:'65',role:'trainer',position:'Ritmos'})).body;
    const lesson=(await call('/classes','POST',{name:'Lambadão',trainer_id:trainer.id,day_of_week:day,start_time:'19:00',end_time:'20:00',room:'Sala 1',capacity:1})).body;
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=';
    const media=await call('/media','POST',{base64:png,mime:'image/png',license:'cc0',attribution:''});
    assert.equal(media.status,201); assert.match(media.body.path,/^\/media\//);
    const file=await fetch(`${base}${media.body.path}`); assert.equal(file.status,200); assert.match(file.headers.get('content-type'),/image\/png/);
    assert.equal((await call(`/members/${members[0].id}`,'PATCH',{photo_path:media.body.path})).body.photo_path,media.body.path);
    const access=(await call('/access','POST',{person_type:'member',person_id:members[0].id,direction:'in'})).body;
    assert.equal(access.allowed,true);
    assert.equal(access.person_name,'Ana');
    assert.equal(access.photo_path,media.body.path);
    assert.equal(access.registration_number,1);
    assert.equal((await call('/access')).body[0].registration_number,1);
    const exercise=(await call('/exercises','POST',{name:'Leg press',machine:'Leg press 45°',muscles:'Pernas',instructions:'Ajuste o banco e mova com controle.',media_path:media.body.path})).body;
    const workout=(await call('/workouts','POST',{member_id:members[0].id,trainer_id:trainer.id,title:'Perna A',focus:'pernas',day_of_week:day,items:[{exercise_id:exercise.id,sets:3,reps:'12',rest_seconds:60}]})).body;
    assert.equal(workout.items[0].media_path,media.body.path);
    for (const member of members) assert.equal((await call('/profiles/students','POST',{member_id:member.id,password:'senha-aluno-123'})).status,200);
    assert.equal((await call('/student/login','POST',{email:'ana@example.com',password:'senha-aluno-123'},'student')).status,200);
    assert.equal((await call('/student/login','POST',{email:'bia@example.com',password:'senha-aluno-123'},'other')).status,200);
    const home=(await call('/student/home','GET',undefined,'student')).body;
    assert.equal(home.workouts.length,1); assert.equal(home.classes[0].available,1);
    assert.equal((await call('/student/home','GET',undefined,'other')).body.workouts.length,0);
    assert.equal((await call(`/student/classes/${lesson.id}/book`,'POST',{date:today},'student')).status,200);
    assert.equal((await call(`/student/classes/${lesson.id}/book`,'POST',{date:today},'other')).status,409);
    assert.equal((await call(`/student/classes/${lesson.id}/cancel`,'POST',{date:today},'student')).status,200);
    assert.equal((await call(`/student/classes/${lesson.id}/book`,'POST',{date:today},'other')).status,200);
    assert.equal((await call(`/student/workouts/${workout.id}/complete`,'POST',{},'other')).status,404);
    assert.equal((await call(`/student/workouts/${workout.id}/complete`,'POST',{},'student')).status,201);
    assert.equal((await call(`/student/workouts/${workout.id}/complete`,'POST',{},'student')).status,409);
    assert.equal((await call('/student/home','GET',undefined,'student')).body.points,10);
    const measure=await call('/student/measurements','POST',{weight_kg:70,height_cm:170},'student');
    assert.equal(measure.status,200); assert.equal(measure.body.bmi,24.2);
    await call('/student/feedback','POST',{rating:5,focus:'pernas',note:'Quero mais treino de pernas'},'student');
    const updated=(await call('/student/home','GET',undefined,'student')).body;
    assert.equal(updated.suggestions[0].title,'Perna A'); assert.equal(updated.measurements.length,1);
    assert.equal((await call('/student/home','GET',undefined,'other')).body.measurements.length,0);
    db.prepare("INSERT INTO point_ledger(member_id,points,reason,source_type,source_id) VALUES (?,90,'Bônus de teste','test',1)").run(members[0].id);
    const reward=await call('/student/rewards/request','POST',{},'student');
    assert.equal(reward.status,201); assert.equal((await call('/student/home','GET',undefined,'student')).body.points,0);
    assert.equal((await call(`/reward-requests/${reward.body.id}/reject`,'PATCH',{},'admin')).status,200);
    assert.equal((await call('/student/home','GET',undefined,'student')).body.points,100);
    assert.equal((await call(`/reward-requests/${reward.body.id}/reject`,'PATCH',{},'admin')).status,409);
    assert.equal((await fetch(`${base}/aluno`)).status,200);
  } finally {
    server.close(); db.close();
    if (resolve(mediaDir).startsWith(resolve(tmpdir())+sep)) rmSync(mediaDir,{recursive:true,force:true});
  }
});
