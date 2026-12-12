const token = new URLSearchParams(location.search).get('token');
const slide = document.querySelector('#slide');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const days = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
let slides = [], current = 0;
function show() {
  if (!slides.length) return;
  slide.innerHTML = slides[current].html;
  document.querySelector('#progress').innerHTML = slides.map((_,i) => `<i class="${i === current ? 'active' : ''}"></i>`).join('');
  current = (current + 1) % slides.length;
}
async function refresh() {
  try {
    if (!token) throw new Error('Token da TV ausente');
    const response = await fetch(`/api/tv/${encodeURIComponent(token)}`, { cache:'no-store' });
    if (!response.ok) throw new Error('TV não encontrada ou desativada');
    const data = await response.json();
    document.querySelector('#screen-name').textContent = data.screen.name;
    const next = [];
    if (data.classes.length) next.push({ html:`<div class="schedule"><small>PROGRAMAÇÃO SEMANAL</small><h1>Encontre sua próxima aula.</h1><div class="week">${days.map((day,i) => `<div class="day"><h2>${day}</h2>${data.classes.filter(c => c.day_of_week === i).map(c => `<div class="lesson"><strong>${escapeHtml(c.name)}</strong><span>${c.start_time}–${c.end_time} · ${escapeHtml(c.room)}</span><span>${escapeHtml(c.trainer_name)}</span></div>`).join('') || '<div class="empty">Sem aulas</div>'}</div>`).join('')}</div></div>` });
    for (const campaign of data.campaigns) {
      if (campaign.image_path) next.push({ html:`<div class="image-slide"><img src="${escapeHtml(campaign.image_path)}" alt="${escapeHtml(campaign.title)}"><div><small>NOVIDADE HEYFIT</small><h1>${escapeHtml(campaign.title)}</h1></div></div>` });
      next.push({ html:`<div class="ad"><small>NOVIDADE HEYFIT</small><h1>${escapeHtml(campaign.title)}</h1><p>${escapeHtml(campaign.message)}</p></div>` });
    }
    if (!next.length) next.push({ html:'<div class="intro"><small>HEYFIT TV</small><h1>Bem-vindo à academia</h1><p>Seu espaço para se movimentar e evoluir.</p></div>' });
    slides = next; current = 0; show();
  } catch (error) { slide.innerHTML = `<div class="intro"><small>HEYFIT TV</small><h1>Não foi possível carregar.</h1><p>${escapeHtml(error.message)}</p></div>`; }
}
function updateClock() { document.querySelector('#clock').textContent = new Date().toLocaleString('pt-BR',{timeZone:'America/Cuiaba',weekday:'long',hour:'2-digit',minute:'2-digit'}); }
updateClock(); refresh(); setInterval(updateClock,30000); setInterval(() => { if (slides.length) show(); },8000); setInterval(refresh,60000);
