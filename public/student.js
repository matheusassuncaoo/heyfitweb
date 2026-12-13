const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const money = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const date = value => new Date(`${value}T12:00:00Z`).toLocaleDateString('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'long'});
const shortDate = value => new Date(`${value}T12:00:00Z`).toLocaleDateString('pt-BR',{timeZone:'UTC',day:'2-digit',month:'short'});
const weekdays = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
let data = null, view = 'today', openWorkout = null;
let liveSource = null, liveTimer = null, livePending = false;
async function api(path,method='GET',payload) {
  const response = await fetch(`/api/student${path}`,{method,headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined});
  const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Falha na operação'); return result;
}
function notice(message,error=false) { const box=$('#student-notice'); box.textContent=message; box.className=`show${error?' error':''}`; clearTimeout(notice.timer); notice.timer=setTimeout(()=>box.className='',4000); }
const section = (title,subtitle='') => `<div class="section-head"><h2>${title}</h2><small>${subtitle}</small></div>`;
function workoutCard(workout,compact=false) {
  const completed=data.completions.some(c=>c.workout_id===workout.id&&c.completed_date===data.today);
  return `<div class="card ${compact?'primary-card':''}"><div class="row"><span class="tag">${weekdays[workout.day_of_week]}</span>${completed?'<span class="tag green">Concluído hoje</span>':''}</div><h2 style="margin:14px 0 5px">${escapeHtml(workout.title)}</h2><p>${escapeHtml(workout.focus)} · ${workout.items.length} exercícios${workout.trainer_name?` · ${escapeHtml(workout.trainer_name)}`:''}</p><button class="${compact?'main-button':'soft-button'}" data-workout="${workout.id}">Ver execução →</button></div>`;
}
function classCard(item) {
  return `<div class="card"><div class="row"><span class="class-date">${shortDate(item.date)}</span><span class="tag ${item.mine?'green':''}">${item.mine?'Reservada':`${item.available} vagas`}</span></div><h2 style="margin:12px 0 4px">${escapeHtml(item.name)}</h2><p>${item.start_time}–${item.end_time} · ${escapeHtml(item.room)}<br>com ${escapeHtml(item.trainer_name)}</p><button class="${item.mine?'ghost-button':'soft-button'}" data-action="${item.mine?'cancel':'book'}" data-id="${item.id}" data-date="${item.date}" ${!item.mine&&item.available===0?'disabled':''}>${item.mine?'Cancelar reserva':item.available?'Quero participar →':'Turma cheia'}</button></div>`;
}
function renderToday() {
  const day=new Date(`${data.today}T12:00:00Z`).getUTCDay();
  const todayWorkouts=data.workouts.filter(w=>w.day_of_week===day);
  const todayClasses=data.classes.filter(c=>c.date===data.today);
  return `<div class="hero"><span class="kicker">SUA JORNADA HEYFIT</span><h1>Olá, ${escapeHtml(data.student.name.split(' ')[0])} 👋</h1><p>Seu próximo passo está aqui. Um treino de cada vez.</p><div class="hero-meta"><span>${data.membership?escapeHtml(data.membership.plan_name):'Sem plano vigente'}</span><span>${data.points} pontos</span></div></div>${section('Seu treino de hoje',weekdays[day])}${todayWorkouts.length?todayWorkouts.map(w=>workoutCard(w,true)).join(''):'<div class="card empty">Nenhum treino programado para hoje. Confira a sua semana em Treinos.</div>'}${section('Aulas de hoje',`${todayClasses.length} na programação`)}${todayClasses.length?todayClasses.map(classCard).join(''):'<div class="card empty">Sem aulas coletivas hoje.</div>'}${data.suggestions.length?`${section('Combina com seu foco')}${data.suggestions.map(s=>`<div class="card"><span class="tag">${escapeHtml(s.focus)}</span><h3 style="margin:10px 0">${escapeHtml(s.title)}</h3><button class="soft-button" data-workout="${s.id}">Ver treino</button></div>`).join('')}`:''}`;
}
function renderClasses() {
  return `<span class="kicker">AGENDA COLETIVA</span><h1>Aulas para você</h1><p class="muted">Reserve sua vaga nos próximos 14 dias. A lotação é atualizada para todos.</p>${data.classes.length?data.classes.map(classCard).join(''):'<div class="card empty">Nenhuma aula programada ainda.</div>'}`;
}
function renderWorkouts() {
  if (openWorkout) {
    const workout=data.workouts.find(w=>w.id===openWorkout);
    if (!workout) openWorkout=null;
    else {
      const todayDay=new Date(`${data.today}T12:00:00Z`).getUTCDay();
      const completed=data.completions.some(c=>c.workout_id===workout.id&&c.completed_date===data.today);
      return `<button class="ghost-button" data-action="back-workouts">← Todos os treinos</button><div class="section-head"><div><span class="kicker">${weekdays[workout.day_of_week].toUpperCase()} · ${escapeHtml(workout.focus.toUpperCase())}</span><h1 style="margin:8px 0">${escapeHtml(workout.title)}</h1><p class="muted">${workout.trainer_name?`Prescrito por ${escapeHtml(workout.trainer_name)}`:'Seu plano individual'}</p></div></div><div class="exercise-list">${workout.items.map((item,index)=>`<div class="exercise-card"><span class="tag">${String(index+1).padStart(2,'0')}</span><h2 style="margin:12px 0 4px">${escapeHtml(item.name)}</h2><small>${escapeHtml(item.machine)} · ${escapeHtml(item.muscles)}</small>${item.media_path?`<img src="${escapeHtml(item.media_path)}" alt="Execução de ${escapeHtml(item.name)}" loading="lazy">`:''}<p><strong>${item.sets} séries × ${escapeHtml(item.reps)} repetições</strong> · ${item.rest_seconds}s de descanso</p><p>${escapeHtml(item.instructions)}</p></div>`).join('')}</div><div class="card primary-card"><h3>Terminou o treino?</h3><p>Concluir uma vez no dia soma 10 pontos à sua jornada.</p><button class="main-button" data-action="complete" data-id="${workout.id}" ${completed||todayDay!==workout.day_of_week?'disabled':''}>${completed?'Concluído hoje ✓':todayDay!==workout.day_of_week?'Disponível no dia programado':'Concluir treino +10 pontos'}</button></div>`;
    }
  }
  return `<span class="kicker">SEU PLANO</span><h1>Treinos para você</h1><p class="muted">Sequências definidas para você, com máquinas, músculos e execução.</p>${data.workouts.length?data.workouts.map(w=>workoutCard(w)).join(''):'<div class="card empty">Seu treino individual ainda não foi cadastrado. Converse com a equipe.</div>'}`;
}
function renderEvolution() {
  const latest=data.measurements[0], ordered=[...data.measurements].reverse();
  return `<span class="kicker">ACOMPANHAMENTO</span><h1>Sua evolução</h1><p class="muted">Registre seu mês, compartilhe como está se sentindo e acompanhe seus pontos.</p><div class="tile-grid"><div class="tile"><small>Pontos disponíveis</small><strong>${data.points}</strong></div><div class="tile"><small>Último IMC</small><strong>${latest?latest.bmi.toFixed(1).replace('.',','):'—'}</strong></div></div>${section('Medidas mensais')}<div class="card"><p>IMC é um cálculo de acompanhamento, não um diagnóstico. Se tiver dúvidas sobre saúde, consulte um profissional qualificado.</p>${ordered.length?`<div class="bmi-list">${ordered.map(m=>`<div class="bmi-column"><b>${m.bmi.toFixed(1)}</b><div style="height:${Math.max(30,Math.min(100,m.bmi*3))}px"></div><small>${m.month.slice(5)}/${m.month.slice(2,4)}</small></div>`).join('')}</div>`:''}<form id="measure-form"><div class="form-row"><label>Peso (kg)<input type="number" name="weight_kg" min="20" max="500" step="0.1" value="${latest?.month===data.today.slice(0,7)?latest.weight_kg:''}" required></label><label>Altura (cm)<input type="number" name="height_cm" min="100" max="250" step="0.1" value="${latest?.month===data.today.slice(0,7)?latest.height_cm:''}" required></label></div><button class="soft-button">Salvar medida deste mês</button></form></div>${section('Trocar pontos por desconto')}<div class="card"><div class="point-balance">${data.points} <small style="font-size:13px">pontos</small></div><p>Com 100 pontos, solicite R$ 10 de desconto. A equipe analisa e aplica o benefício manualmente.</p><button class="main-button" data-action="reward" ${data.points<100?'disabled':''}>Solicitar desconto · 100 pontos</button></div>${section('Como foi seu treino?')}<div class="card"><form id="feedback-form"><label>Nota da experiência<select name="rating"><option value="5">5 · Ótimo</option><option value="4">4 · Bom</option><option value="3">3 · Regular</option><option value="2">2 · Poderia melhorar</option><option value="1">1 · Não gostei</option></select></label><label>Qual músculo ou foco te interessa?<select name="focus"><option value="pernas">Pernas</option><option value="costas">Costas</option><option value="peito">Peito</option><option value="ombros">Ombros</option><option value="braços">Braços</option><option value="core">Core</option><option value="cardio">Cardio</option><option value="geral">Geral</option></select></label><label>Quer contar algo mais?<textarea name="note" maxlength="500" placeholder="Conte ao seu professor o que achou..."></textarea></label><button class="soft-button">Enviar feedback</button></form></div>`;
}
function renderProfile() {
  return `<span class="kicker">MINHA CONTA</span><h1>Seu perfil</h1><div class="card"><div class="profile-row"><small>Nome</small><strong>${escapeHtml(data.student.name)}</strong></div><div class="profile-row"><small>E-mail</small><strong>${escapeHtml(data.student.email)}</strong></div><div class="profile-row"><small>Pacote atual</small><strong>${data.membership?`${escapeHtml(data.membership.plan_name)} · ${money(data.membership.price_cents)}/mês`:'Sem matrícula vigente'}</strong></div>${data.membership?`<div class="profile-row"><small>Vigência</small><strong>${shortDate(data.membership.start_date)} a ${shortDate(data.membership.end_date)}</strong></div>`:''}</div>${section('Benefícios solicitados')}${data.rewards.length?data.rewards.map(r=>`<div class="card row"><div><strong>${money(r.discount_cents)} de desconto</strong><p style="margin:4px 0 0">${r.points_used} pontos</p></div><span class="tag ${r.status==='approved'?'green':''}">${r.status==='pending'?'Em análise':r.status==='approved'?'Aprovado':'Recusado'}</span></div>`).join(''):'<div class="card empty">Nenhum benefício solicitado.</div>'}<div class="card"><p>Seu treino é definido pela equipe. Sugestões por preferência não substituem orientação profissional.</p><button class="ghost-button" data-action="logout">Sair da conta</button></div>`;
}
function render() {
  if (!data) return;
  $('#student-avatar').textContent=data.student.name.charAt(0).toUpperCase();
  document.querySelectorAll('[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view===view));
  $('#student-content').innerHTML=({today:renderToday,classes:renderClasses,workouts:renderWorkouts,evolution:renderEvolution,profile:renderProfile}[view]||renderToday)();
}
async function refresh() { data=await api('/home'); render(); }
function connectLive() {
  if (liveSource || !window.EventSource) return;
  liveSource = new EventSource('/api/student/events');
  liveSource.addEventListener('update', () => {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (document.hidden || document.activeElement?.closest('#student-content form')) { livePending = true; return; }
      livePending = false; refresh().catch(() => {});
    }, 120);
  });
}
function flushLive() {
  if (!livePending || document.hidden || document.activeElement?.closest('#student-content form')) return;
  livePending = false; refresh().catch(() => {});
}
document.addEventListener('focusout', () => setTimeout(flushLive, 0));
document.addEventListener('visibilitychange', flushLive);
async function start() {
  try { await api('/me'); $('#student-login').hidden=true; $('#student-app').hidden=false; await refresh(); connectLive(); }
  catch { liveSource?.close(); liveSource=null; $('#student-login').hidden=false; $('#student-app').hidden=true; }
}
$('#student-login-form').addEventListener('submit',async event=>{
  event.preventDefault(); const input=Object.fromEntries(new FormData(event.target));
  try { await api('/login','POST',input); $('#student-login-error').textContent=''; await start(); }
  catch(error) { $('#student-login-error').textContent=error.message; }
});
document.addEventListener('click',async event=>{
  const navigation=event.target.closest('[data-view]');
  if (navigation) { view=navigation.dataset.view; openWorkout=null; render(); window.scrollTo(0,0); return; }
  const workout=event.target.closest('[data-workout]');
  if (workout) { openWorkout=Number(workout.dataset.workout); view='workouts'; render(); window.scrollTo(0,0); return; }
  const button=event.target.closest('[data-action]'); if (!button) return;
  try {
    const action=button.dataset.action;
    if (action==='back-workouts') { openWorkout=null; render(); return; }
    if (action==='logout') { liveSource?.close(); liveSource=null; await api('/logout','POST'); data=null; view='today'; await start(); return; }
    if (action==='book'||action==='cancel') { await api(`/classes/${button.dataset.id}/${action}`,'POST',{date:button.dataset.date}); notice(action==='book'?'Vaga reservada':'Reserva cancelada'); }
    if (action==='complete') { await api(`/workouts/${button.dataset.id}/complete`,'POST'); notice('Treino concluído! +10 pontos'); }
    if (action==='reward') { await api('/rewards/request','POST'); notice('Desconto solicitado'); }
    await refresh();
  } catch(error) { notice(error.message,true); }
});
document.addEventListener('submit',async event=>{
  if (!['measure-form','feedback-form'].includes(event.target.id)) return;
  event.preventDefault(); const input=Object.fromEntries(new FormData(event.target));
  try {
    if (event.target.id==='measure-form') await api('/measurements','POST',{weight_kg:Number(input.weight_kg),height_cm:Number(input.height_cm)});
    else await api('/feedback','POST',{rating:Number(input.rating),focus:input.focus,note:input.note});
    notice('Registro salvo'); await refresh();
  } catch(error) { notice(error.message,true); }
});
start();
