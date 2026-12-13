import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.js';

test('TV recebe alteração de campanha por evento sem polling', async () => {
  const { server, db } = createApp({ dbPath: ':memory:', adminEmail: 'admin@example.com', adminPassword: 'senha-segura-123' });
  server.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const controller = new AbortController();
  let reader;
  try {
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'senha-segura-123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const post = async (path, data) => {
      const response = await fetch(`${base}/api${path}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(data) });
      assert.equal(response.status, 201);
      return response.json();
    };
    const screen = await post('/screens', { name: 'Recepção', mode: 'mixed' });
    const stream = await fetch(`${base}/api/tv/${screen.token}/events`, { signal: controller.signal });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    reader = stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /event: ready/);

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cuiaba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await post('/campaigns', { title: 'Aula nova', message: 'Venha participar', start_date: today, end_date: today, priority: 1 });
    const update = await Promise.race([
      reader.read(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Evento não chegou em tempo real')), 1500))
    ]);
    const message = new TextDecoder().decode(update.value);
    assert.match(message, /event: update/);
    assert.match(message, /"path":"\/api\/campaigns"/);
    const playlist = await fetch(`${base}/api/tv/${screen.token}`);
    assert.equal((await playlist.json()).campaigns[0].title, 'Aula nova');
  } finally {
    controller.abort();
    try { await reader?.cancel(); } catch {}
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('admin e aluno recebem alterações com sessões separadas', async () => {
  const { server, db } = createApp({ dbPath: ':memory:', adminEmail: 'admin@example.com', adminPassword: 'senha-segura-123' });
  server.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const controllers = [new AbortController(), new AbortController()];
  const readers = [];
  try {
    const send = async (path, method, payload, cookie = '') => fetch(`${base}/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    const adminLogin = await send('/login','POST',{email:'admin@example.com',password:'senha-segura-123'});
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
    const member = await (await send('/members','POST',{name:'Camila',email:'camila@example.com',phone:'65'},adminCookie)).json();
    await send('/profiles/students','POST',{member_id:member.id,password:'senha-aluno-123'},adminCookie);
    const studentLogin = await send('/student/login','POST',{email:'camila@example.com',password:'senha-aluno-123'});
    const studentCookie = studentLogin.headers.get('set-cookie').split(';')[0];
    const endpoints = [['/events',adminCookie],['/student/events',studentCookie]];
    for (let i=0;i<endpoints.length;i++) {
      const [path,cookie] = endpoints[i];
      const response = await fetch(`${base}/api${path}`, { headers:{cookie}, signal:controllers[i].signal });
      assert.equal(response.status,200);
      const reader = response.body.getReader(); readers.push(reader);
      assert.match(new TextDecoder().decode((await reader.read()).value),/event: ready/);
    }
    const changed = await send(`/members/${member.id}`,'PATCH',{name:'Camila Souza'},adminCookie);
    assert.equal(changed.status,200);
    for (const reader of readers) {
      const update = await Promise.race([reader.read(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Sincronização não chegou')),1500))]);
      assert.match(new TextDecoder().decode(update.value),/"path":"\/api\/members\/1"/);
    }
  } finally {
    controllers.forEach(controller => controller.abort());
    for (const reader of readers) try { await reader.cancel(); } catch {}
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});
