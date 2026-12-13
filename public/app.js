import { extraPages, renderExtra, submitExtra, actionExtra } from './features-ui.js';
import { studentAdminPages, renderStudentAdmin, submitStudentAdmin, actionStudentAdmin, workoutItemRow } from './student-admin-ui.js';
import { mediaFields, uploadSelectedMedia } from './media-ui.js';
const $ = (s) => document.querySelector(s);
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (c) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c / 100);
const date = (d) => d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—';
const localToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cuiaba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
let page = 'overview', cache = {}, editing = null, cameraStream = null, lastAccessResult = null;
let liveSource = null, liveTimer = null, livePending = false;
async function api(path, method = 'GET', payload) {
  const res = await fetch(`/api${path}`, { method, headers: payload ? { 'Content-Type': 'application/json' } : {}, body: payload ? JSON.stringify(payload) : undefined });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Erro na operação'); return data;
}
function notice(text, error = false) { const n = $('#notice'); n.textContent = text; n.className = `show${error ? ' error' : ''}`; clearTimeout(notice.timer); notice.timer = setTimeout(() => n.className = '', 4000); }
function table(headers, rows) { return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${headers.length}" class="empty">Nenhum registro ainda.</td></tr>`}</tbody></table></div>`; }
const pill = (label, type = '') => `<span class="pill ${type}">${label}</span>`;
const head = (label, title, subtitle, action = '') => `<div class="page-head"><div><p class="eyebrow">${label}</p><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>`;
function memberForm(m) { return `<div class="card"><div class="card-head"><h2>${m ? 'Editar aluno' : 'Novo aluno'}</h2></div><form class="grid" id="member-form" data-id="${m?.id || ''}"><label>Nome completo<input name="name" value="${escapeHtml(m?.name)}" required maxlength="120"></label><label>E-mail<input name="email" type="email" value="${escapeHtml(m?.email)}" required></label><label>Telefone<input name="phone" value="${escapeHtml(m?.phone)}" required maxlength="30"></label><label class="full">Foto do aluno (PNG, JPEG ou WebP até 5 MB)<input type="file" name="media_file" accept="image/png,image/jpeg,image/webp"></label><input type="hidden" name="media_license" value="own">${m?.photo_path?`<div class="full"><img class="member-photo-preview" src="${escapeHtml(m.photo_path)}" alt="Foto de ${escapeHtml(m.name)}"></div>`:''}<div class="form-actions"><button class="primary" type="submit">Salvar aluno</button><button class="secondary" type="button" data-action="cancel">Cancelar</button></div></form></div>`; }
function planForm(p) { return `<div class="card"><div class="card-head"><h2>${p ? 'Editar plano' : 'Novo plano'}</h2></div><form class="grid" id="plan-form" data-id="${p?.id || ''}"><label>Nome do plano<input name="name" value="${escapeHtml(p?.name)}" required maxlength="120"></label><label>Preço mensal (R$)<input name="price" type="number" min="0.01" step="0.01" value="${p ? (p.price_cents / 100).toFixed(2) : ''}" required></label><label>Duração (meses)<input name="duration_months" type="number" min="1" max="36" value="${p?.duration_months || 1}" required></label><div class="form-actions"><button class="primary" type="submit">Salvar plano</button><button class="secondary" type="button" data-action="cancel">Cancelar</button></div></form></div>`; }
function subscriptionForm() { const members = cache.members.filter(m => m.active), plans = cache.plans.filter(p => p.active); return `<div class="card"><h2>Nova matrícula</h2><p class="subtitle">A primeira cobrança será criada automaticamente.</p><form class="grid" id="subscription-form" style="margin-top:20px"><label>Aluno<select name="member_id" required><option value="">Selecione</option>${members.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('')}</select></label><label>Plano<select name="plan_id" required><option value="">Selecione</option>${plans.map(p => `<option value="${p.id}">${escapeHtml(p.name)} · ${money(p.price_cents)}/mês</option>`).join('')}</select></label><label>Data de início<input type="date" name="start_date" value="${localToday}" required></label><div class="form-actions"><button class="primary">Matricular</button><button class="secondary" type="button" data-action="cancel">Cancelar</button></div></form></div>`; }
function checkinForm() { return `<div class="card"><h2>Registrar entrada</h2><p class="subtitle">Alunos com matrícula vigente e sem cobrança vencida.</p><form class="grid" id="checkin-form" style="margin-top:20px"><label>Aluno<select name="member_id" required><option value="">Selecione</option>${cache.members.filter(m => m.active).map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('')}</select></label><div class="form-actions"><button class="primary">Registrar entrada</button></div></form></div>`; }
function accessGreeting(result) {
  const firstName = (result.person_name || result.person || '').split(' ')[0];
  return result.allowed
    ? result.person_type === 'member' ? result.direction === 'out' ? `Até logo, ${firstName}!` : `${firstName}, acesso liberado. Bom treino!` : `${firstName}, ${result.direction === 'out' ? 'saída' : 'entrada'} liberada.`
    : `${firstName}, acesso não liberado. Procure a recepção.`;
}
function accessIdentity(result) {
  if (!result) return '<div class="access-identity access-waiting"><span class="access-avatar">?</span><div><strong>Aguardando validação</strong><small>Foto, nome e matrícula aparecem aqui após a leitura assistida.</small></div></div>';
  const allowed = Boolean(result.allowed);
  const name = result.person_name || result.person || 'Pessoa';
  const number = result.person_type === 'member' && result.registration_number ? `Matrícula #${String(result.registration_number).padStart(4,'0')}` : result.person_type === 'staff' ? 'Equipe HeyFit' : 'Sem matrícula ativa';
  const photo = result.photo_path ? `<img class="access-avatar" src="${escapeHtml(result.photo_path)}" alt="Foto de ${escapeHtml(name)}">` : `<span class="access-avatar">${escapeHtml(name.charAt(0).toUpperCase())}</span>`;
  return `<div class="access-identity ${allowed?'access-allowed':'access-denied'}">${photo}<div><span class="access-eyebrow">${allowed ? result.direction === 'out' ? 'SAÍDA LIBERADA' : 'ENTRADA LIBERADA' : 'ACESSO NÃO LIBERADO'}</span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(number)} · ${escapeHtml(result.message || result.reason)}</small><p class="access-greeting">${escapeHtml(accessGreeting(result))}</p></div><button type="button" class="secondary" data-action="repeat-access">Ouvir mensagem</button></div>`;
}
function speakAccess(result) {
  if (!result) return;
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance !== 'function') { notice('Áudio indisponível neste navegador',true); return; }
  const speech = new SpeechSynthesisUtterance(accessGreeting(result));
  speech.lang = 'pt-BR'; speech.rate = .96; speech.pitch = 1.08;
  const voices = window.speechSynthesis.getVoices().filter(voice => /^pt(-BR)?$/i.test(voice.lang));
  speech.voice = voices.find(voice => /maria|luciana|francisca|camila|helena|female|feminina/i.test(voice.name)) || voices[0] || null;
  window.speechSynthesis.cancel(); window.speechSynthesis.speak(speech);
}
function render() {
  const c = $('#content');
  if (page === 'overview') { const d = cache.dashboard; c.innerHTML = head('BEM-VINDO AO HEYFIT', 'Visão geral', 'Pessoas, aulas, acesso e comunicação em um só lugar.') + `<div class="stats">${[['Alunos ativos', d.activeMembers], ['Matrículas vigentes', d.activeSubscriptions], ['Profissionais ativos', d.activeStaff], ['Aulas semanais', d.weeklyClasses], ['Cobranças vencidas', d.overdueInvoices], ['Recebido no mês', money(d.receivedCents)], ['Entradas hoje', d.checkinsToday], ['Campanhas no ar', d.activeCampaigns]].map(([label,value]) => `<div class="stat"><small>${label}</small><strong>${value}</strong><i></i></div>`).join('')}</div><div class="card"><div class="card-head"><h2>Tudo conectado</h2></div><p class="subtitle">Organize a grade semanal e as campanhas uma vez. As TVs cadastradas exibem a programação automaticamente.</p><div class="actions" style="margin-top:20px"><button class="primary" data-page="classes">Ver aulas</button><button class="secondary" data-page="screens">Gerenciar TVs</button><button class="secondary" data-page="access">Acesso e ponto</button></div></div>`; }
  if (page === 'members') { const ms = cache.members; c.innerHTML = head('CADASTRO', 'Alunos', `${ms.length} ${ms.length === 1 ? 'aluno cadastrado' : 'alunos cadastrados'}`, '<button class="primary" data-action="new">+ Novo aluno</button>') + (editing === 'new' ? memberForm() : Number.isInteger(editing) ? memberForm(ms.find(m => m.id === editing)) : '') + `<div class="card"><div class="toolbar"><input id="search" placeholder="Buscar por nome ou e-mail" aria-label="Buscar alunos"></div><div id="member-table">${membersTable(ms)}</div></div>`; }
  if (page === 'plans') { const ps = cache.plans; c.innerHTML = head('PRODUTOS', 'Planos', 'Defina os valores e a duração de cada plano.', '<button class="primary" data-action="new">+ Novo plano</button>') + (editing === 'new' ? planForm() : Number.isInteger(editing) ? planForm(ps.find(p => p.id === editing)) : '') + `<div class="card">${table(['Plano','Mensalidade','Duração','Status',''], ps.map(p => `<tr><td><strong>${escapeHtml(p.name)}</strong></td><td>${money(p.price_cents)}</td><td>${p.duration_months} ${p.duration_months === 1 ? 'mês' : 'meses'}</td><td>${pill(p.active ? 'Ativo' : 'Inativo', p.active ? '' : 'off')}</td><td><button class="inline-btn" data-action="edit" data-id="${p.id}">Editar</button><button class="inline-btn" data-action="toggle" data-id="${p.id}">${p.active ? 'Desativar' : 'Ativar'}</button></td></tr>`))}</div>`; }
  if (page === 'subscriptions') { const ss = cache.subscriptions; c.innerHTML = head('VÍNCULOS', 'Matrículas', 'Histórico de planos contratados.', '<button class="primary" data-action="new">+ Nova matrícula</button>') + (editing === 'new' ? subscriptionForm() : '') + `<div class="card">${table(['Aluno','Plano','Início','Fim','Mensalidade','Situação'], ss.map(s => `<tr><td><strong>${escapeHtml(s.member_name)}</strong></td><td>${escapeHtml(s.plan_name)}</td><td>${date(s.start_date)}</td><td>${date(s.end_date)}</td><td>${money(s.price_cents)}</td><td>${pill(s.start_date <= localToday && s.end_date >= localToday ? 'Vigente' : s.start_date > localToday ? 'Futura' : 'Encerrada', s.end_date < localToday ? 'off' : '')}</td></tr>`))}</div>`; }
  if (page === 'invoices') { const is = cache.invoices; c.innerHTML = head('FINANCEIRO', 'Cobranças', 'Acompanhe vencimentos e registre recebimentos.', '<button class="primary" data-action="generate">Gerar cobranças</button>') + `<div class="card">${table(['Aluno','Plano','Vencimento','Valor','Status',''], is.map(i => `<tr><td><strong>${escapeHtml(i.member_name)}</strong></td><td>${escapeHtml(i.plan_name)}</td><td>${date(i.due_date)}</td><td>${money(i.amount_cents)}</td><td>${i.paid_at ? pill('Paga') : i.due_date < localToday ? pill('Vencida','late') : pill('Pendente','off')}</td><td>${i.paid_at ? '' : `<button class="inline-btn" data-action="pay" data-id="${i.id}">Marcar paga</button>`}</td></tr>`))}</div>`; }
  if (page === 'checkins') { const cs = cache.checkins; c.innerHTML = head('ACESSO', 'Entradas', 'Registre e consulte as entradas dos alunos.') + checkinForm() + `<div class="card"><div class="card-head"><h2>Últimas entradas</h2></div>${table(['Aluno','Data','Horário'], cs.map(i => `<tr><td><strong>${escapeHtml(i.member_name)}</strong></td><td>${date(i.visit_date)}</td><td>${new Date(`${i.created_at.replace(' ','T')}Z`).toLocaleTimeString('pt-BR',{timeZone:'America/Cuiaba',hour:'2-digit',minute:'2-digit'})}</td></tr>`))}</div>`; }
  if (extraPages.includes(page)) {
    c.innerHTML = renderExtra(page, cache, editing, { escapeHtml, date, table, pill, head, localToday });
    if (page === 'campaigns' && $('#campaign-form')) {
      $('#campaign-form .form-actions').insertAdjacentHTML('beforebegin',mediaFields);
      const current = cache.campaigns.find(x => x.id === editing);
      if (current?.image_path) $('#campaign-form .form-actions').insertAdjacentHTML('beforebegin',`<div class="full"><p class="subtitle">Imagem atual</p><img class="exercise-preview" src="${escapeHtml(current.image_path)}" alt="Imagem da campanha"></div>`);
    }
    if (page === 'access' && cache.access.length) {
      const last = cache.access[0];
      if (last.person_type === 'staff') {
        $('#access-kind').value = 'staff';
        $('#access-person').innerHTML = '<option value="">Selecione</option>' + $('#staff-options').innerHTML;
      }
      $('#access-person').value = String(last.person_id);
    }
    if (page === 'access') {
      const access = lastAccessResult || cache.access[0] || null;
      c.querySelector('.info-banner').insertAdjacentHTML('afterend',`<div class="card camera-card"><div class="card-head"><div><h2>Câmera de acesso</h2><p class="subtitle">Prévia ao vivo neste dispositivo. Nenhuma imagem é enviada ou gravada.</p></div><div class="actions"><button class="secondary" data-action="start-camera">Ligar câmera</button><button class="secondary" data-action="stop-camera">Desligar</button></div></div><div class="camera-frame"><video id="access-camera" autoplay muted playsinline></video><div id="access-result" class="camera-result">${access ? `${access.allowed ? '✓ Acesso liberado' : '✕ Acesso negado'} · ${escapeHtml(access.person_name || access.person)} · ${escapeHtml(access.message || access.reason)}` : 'Aguardando validação'}</div></div>${accessIdentity(access)}</div>`);
      if (cameraStream) $('#access-camera').srcObject = cameraStream;
    }
  }
  if (studentAdminPages.includes(page)) c.innerHTML = renderStudentAdmin(page,cache,editing,{ head,table,pill });
}
function membersTable(ms) { return table(['Aluno','E-mail','Telefone','Status',''], ms.map(m => `<tr><td><strong>${escapeHtml(m.name)}</strong></td><td>${escapeHtml(m.email)}</td><td>${escapeHtml(m.phone)}</td><td>${pill(m.active ? 'Ativo' : 'Inativo', m.active ? '' : 'off')}</td><td><button class="inline-btn" data-action="edit" data-id="${m.id}">Editar</button><button class="inline-btn" data-action="toggle" data-id="${m.id}">${m.active ? 'Desativar' : 'Ativar'}</button></td></tr>`)); }
async function load() { const paths = ['/dashboard','/members','/plans','/subscriptions','/invoices','/checkins','/staff','/access','/timeclock','/classes','/campaigns','/screens','/profile','/profiles','/exercises','/workouts','/student-feedback','/reward-requests']; const values = await Promise.all(paths.map(p => api(p))); cache = Object.fromEntries(paths.map((p,i) => [p.slice(1),values[i]])); $('#admin-name').textContent = cache.profile.display_name; $('#admin-avatar').textContent = cache.profile.display_name.charAt(0).toUpperCase(); render(); }
function connectLive() {
  if (liveSource || !window.EventSource) return;
  liveSource = new EventSource('/api/events');
  liveSource.addEventListener('update', () => {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (document.hidden || editing || document.activeElement?.closest('#content form')) { livePending = true; return; }
      livePending = false; load().catch(() => {});
    }, 120);
  });
}
function flushLive() {
  if (!livePending || document.hidden || editing || document.activeElement?.closest('#content form')) return;
  livePending = false; load().catch(() => {});
}
document.addEventListener('focusout', () => setTimeout(flushLive, 0));
document.addEventListener('visibilitychange', flushLive);
async function start() { try { const me = await api('/me'); $('#admin-email').textContent = me.email; $('#admin-name').textContent = me.display_name; $('#admin-avatar').textContent = me.display_name.charAt(0).toUpperCase(); $('#today').textContent = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: 'long', year: 'numeric' }); $('#login').hidden = true; $('#app').hidden = false; await load(); connectLive(); } catch { liveSource?.close(); liveSource = null; $('#login').hidden = false; $('#app').hidden = true; } }
$('#login-form').addEventListener('submit', async e => { e.preventDefault(); const data = Object.fromEntries(new FormData(e.currentTarget)); try { await api('/login','POST',data); $('#login-error').textContent = ''; await start(); } catch(err) { $('#login-error').textContent = err.message; } });
$('#logout').addEventListener('click', async () => { stopCamera(); liveSource?.close(); liveSource = null; await api('/logout','POST'); page = 'overview'; editing = null; await start(); });
$('#menu').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
$('#more-menu').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
function stopCamera() { cameraStream?.getTracks().forEach(track => track.stop()); cameraStream = null; if ($('#access-camera')) $('#access-camera').srcObject = null; }
document.addEventListener('click', async e => {
  const nav = e.target.closest('[data-page]');
  if (nav) {
    if (page === 'access' && nav.dataset.page !== 'access') stopCamera();
    page = nav.dataset.page; editing = null; livePending = false;
    document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    $('.sidebar').classList.remove('open'); render(); return;
  }
  const button = e.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action, id = Number(button.dataset.id);
  try {
    if (action === 'repeat-access') { speakAccess(lastAccessResult || cache.access[0]); return; }
    if (action === 'start-camera') {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Câmera requer localhost ou HTTPS');
      stopCamera(); cameraStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
      $('#access-camera').srcObject = cameraStream; notice('Câmera ligada'); return;
    }
    if (action === 'stop-camera') { stopCamera(); notice('Câmera desligada'); return; }
    if (action === 'add-workout-item') { $('#workout-items').insertAdjacentHTML('beforeend',workoutItemRow(cache.exercises)); return; }
    if (action === 'remove-workout-item') { if (document.querySelectorAll('.workout-item').length > 1) button.closest('.workout-item').remove(); return; }
    if (action === 'new') editing = 'new';
    if (action === 'edit') editing = id;
    if (action === 'cancel') editing = null;
    if (action === 'toggle' && ['members','plans'].includes(page)) {
      const item = cache[page].find(x => x.id === id);
      await api(`/${page}/${id}`,'PATCH',{active:!item.active}); notice('Status atualizado'); await load(); return;
    }
    if (action === 'pay') { await api(`/invoices/${id}/pay`,'PATCH'); notice('Pagamento registrado'); await load(); return; }
    if (action === 'generate') { const result = await api('/billing/generate','POST'); notice(`${result.created} cobrança(s) gerada(s)`); await load(); return; }
    if (extraPages.includes(page) && !['new','edit','cancel'].includes(action)) {
      const message = await actionExtra(action,page,id,cache,api); if (message) notice(message);
      if (action === 'toggle') await load(); return;
    }
    if (studentAdminPages.includes(page) && !['new','edit','cancel'].includes(action)) {
      const message = await actionStudentAdmin(action,page,id,cache,api); if (message) notice(message);
      if (message) await load(); return;
    }
    render();
  } catch(error) { notice(error.message,true); }
});
document.addEventListener('input', e => { if (e.target.id === 'search') { const q = e.target.value.trim().toLowerCase(); $('#member-table').innerHTML = membersTable(cache.members.filter(m => `${m.name} ${m.email}`.toLowerCase().includes(q))); } });
document.addEventListener('change', e => { if (e.target.id === 'access-kind') { const options = e.target.value === 'member' ? $('#member-options').innerHTML : $('#staff-options').innerHTML; $('#access-person').innerHTML = '<option value="">Selecione</option>' + options; } });
document.addEventListener('submit', async e => {
  const allowed = ['member-form','plan-form','subscription-form','checkin-form','staff-form','class-form','campaign-form','screen-form','access-form','admin-profile-form','student-account-form','exercise-form','workout-form'];
  if (!allowed.includes(e.target.id)) return;
  e.preventDefault(); const f = e.target, x = Object.fromEntries(new FormData(f)), id = f.dataset.id;
  try {
    let result;
    if (f.id === 'member-form') {
      const uploaded = await uploadSelectedMedia(f,api);
      await api(`/members${id ? `/${id}` : ''}`,id ? 'PATCH' : 'POST',{
        name:x.name,email:x.email,phone:x.phone,...(uploaded ? {photo_path:uploaded.path} : {})
      });
    }
    if (f.id === 'plan-form') await api(`/plans${id ? `/${id}` : ''}`,id ? 'PATCH' : 'POST',{ name:x.name, price_cents:Math.round(Number(x.price) * 100), duration_months:Number(x.duration_months) });
    if (f.id === 'subscription-form') await api('/subscriptions','POST',{ member_id:Number(x.member_id), plan_id:Number(x.plan_id), start_date:x.start_date });
    if (f.id === 'checkin-form') await api('/checkins','POST',{ member_id:Number(x.member_id) });
    if (extraPages.includes(page)) result = await submitExtra(f,x,api,e.submitter);
    if (studentAdminPages.includes(page)) result = await submitStudentAdmin(f,x,api);
    if (f.id === 'access-form') lastAccessResult = result;
    editing = null; notice(f.id === 'access-form' ? result.message : 'Registro salvo com sucesso', f.id === 'access-form' && result.allowed === false);
    if (f.id === 'access-form') speakAccess(result);
    await load();
  } catch(error) { notice(error.message,true); }
});
start();
