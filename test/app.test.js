import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.js';

test('fluxo administrativo, cobranças e elegibilidade de entrada', async () => {
  const { server, db } = createApp({ dbPath: ':memory:', adminEmail: 'admin@example.com', adminPassword: 'senha-segura-123' });
  server.listen(0); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function request(path, method = 'GET', data) {
    const res = await fetch(`${base}/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  }
  try {
    assert.equal((await request('/dashboard')).status, 401);
    assert.equal((await request('/login','POST',{email:'admin@example.com',password:'errada'})).status, 401);
    assert.equal((await request('/login','POST',{email:'admin@example.com',password:'senha-segura-123'})).status, 200);
    const m = (await request('/members','POST',{name:'Ana Silva',email:'ANA@example.com',phone:'65999999999'})).body;
    assert.equal(m.email, 'ana@example.com');
    assert.equal((await request('/members','POST',{name:'Outra',email:'ana@example.com',phone:'65'})).status, 409);
    const p = (await request('/plans','POST',{name:'Mensal',price_cents:9900,duration_months:2})).body;
    const d = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const s = (await request('/subscriptions','POST',{member_id:m.id,plan_id:p.id,start_date:d})).body;
    assert.equal(s.price_cents, 9900);
    assert.equal((await request('/subscriptions','POST',{member_id:m.id,plan_id:p.id,start_date:d})).status, 409);
    assert.equal((await request('/invoices')).body.length, 1);
    assert.equal((await request('/billing/generate','POST')).body.created, 0);
    assert.equal((await request('/checkins','POST',{member_id:m.id})).status, 201);
    assert.equal((await request('/checkins','POST',{member_id:m.id})).status, 409);
    const invoice = (await request('/invoices')).body[0];
    assert.equal((await request(`/invoices/${invoice.id}/pay`,'PATCH')).status, 200);
    assert.equal((await request(`/invoices/${invoice.id}/pay`,'PATCH')).status, 409);
    assert.equal((await request('/dashboard')).body.checkinsToday, 1);
    assert.equal((await request(`/members/${m.id}`,'PATCH',{active:false})).status, 200);
    assert.equal((await request('/checkins','POST',{member_id:m.id})).status, 409);
    assert.equal((await request('/logout','POST')).status, 200);
    assert.equal((await request('/members')).status, 401);
  } finally { server.close(); db.close(); }
});

test('cobrança vencida bloqueia entrada até a baixa e geração é idempotente', async () => {
  const { server, db } = createApp({ dbPath: ':memory:', adminEmail: 'admin@example.com', adminPassword: 'senha-segura-123' });
  server.listen(0); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function request(path, method = 'GET', data) { const res = await fetch(`${base}/api${path}`, { method, headers: { cookie, ...(data ? {'content-type':'application/json'} : {}) }, body: data ? JSON.stringify(data) : undefined }); cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie; return { status:res.status, body:await res.json() }; }
  try {
    await request('/login','POST',{email:'admin@example.com',password:'senha-segura-123'});
    const m = (await request('/members','POST',{name:'Bia',email:'bia@example.com',phone:'65'})).body;
    const p = (await request('/plans','POST',{name:'Trimestral',price_cents:8000,duration_months:3})).body;
    const start = new Date(Date.now() - 40*86400000).toISOString().slice(0,10);
    await request('/subscriptions','POST',{member_id:m.id,plan_id:p.id,start_date:start});
    assert.equal((await request('/billing/generate','POST')).body.created, 1);
    assert.equal((await request('/billing/generate','POST')).body.created, 0);
    assert.equal((await request('/checkins','POST',{member_id:m.id})).status, 409);
    for (const i of (await request('/invoices')).body) await request(`/invoices/${i.id}/pay`,'PATCH');
    assert.equal((await request('/checkins','POST',{member_id:m.id})).status, 201);
  } finally { server.close(); db.close(); }
});
