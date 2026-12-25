// Tela de operação
const socket = io({ auth: { role: 'operator', token: TOKEN } });
let ST = null;           // estado completo
let DEVICES = [];
let opResults = [];

function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 4500);
}
const ctrl = (c) => socket.emit('control', c);
const setS = (patch) => { socket.emit('settings', patch); $('#savedHint').textContent = 'Salvo ✓'; clearTimeout(setS._t); setS._t = setTimeout(() => $('#savedHint').textContent = '', 1500); };

// ---------- Navegação ----------
$$('#nav button').forEach(b => b.onclick = () => {
  $$('#nav button').forEach(x => x.classList.toggle('on', x === b));
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + b.dataset.view));
  if (b.dataset.view === 'stats') loadStats();
  if (b.dataset.view === 'photos') loadPhotos();
});

// ---------- Janela do público ----------
const D = window.desktop;
$('#openScreenBtn').onclick = () => D ? D.openScreen() : window.open(`/screen?token=${TOKEN}`, 'screen');
$('#nextDisplayBtn').onclick = () => D ? D.nextDisplay() : toast('Disponível no programa instalado.');
$('#fsBtn').onclick = () => D ? D.toggleFullscreen() : toast('Na tela do público, aperte F11.');
if (!D) { $('#nextDisplayBtn').hidden = true; $('#fwBtn').hidden = true; $('#importFolderBtn').hidden = true; $('#importFolderBtn2').hidden = true; }

// ---------- Controles ao vivo ----------
$('#btnPlay').onclick = () => ctrl({ type: 'playPause' });
$('#btnRestart').onclick = () => ctrl({ type: 'restart' });
$('#btnSkip').onclick = () => ctrl({ type: 'skip' });
$('#btnFinish').onclick = () => ctrl({ type: 'finish' });
$('#btnStartNow').onclick = () => ctrl({ type: 'startNow' });
$('#pUp').onclick = () => ctrl({ type: 'pitch', delta: 1 });
$('#pDown').onclick = () => ctrl({ type: 'pitch', delta: -1 });
$('#vol').oninput = (e) => { $('#volVal').textContent = e.target.value; ctrl({ type: 'volume', value: +e.target.value }); };
$('#toggleQR').onclick = () => ctrl({ type: 'toggleQR' });
$('#clearQueue').onclick = () => { if (confirm('Remover todas as músicas da fila?')) socket.emit('queue:clear'); };

// Fila
$('#queueList').onclick = (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id;
  if (b.dataset.act === 'rm') socket.emit('queue:remove', id);
  else socket.emit('queue:move', { id, dir: b.dataset.act });
};
$('#queueList').addEventListener('change', (e) => {
  if (e.target.classList.contains('singer') && !e.target.classList.contains('duet')) socket.emit('queue:singer', { id: e.target.closest('[data-id]').dataset.id, singer: e.target.value });
  if (e.target.classList.contains('duet')) socket.emit('queue:duet', { id: e.target.closest('[data-id]').dataset.id, duet: e.target.value });
});

// Busca
$('#opSearch').onsubmit = (e) => {
  e.preventDefault();
  const q = $('#opQ').value.trim(); if (!q) return;
  $('#opResults').innerHTML = '<div class="empty">Buscando…</div>';
  socket.emit('search', q, (r) => {
    opResults = r.items || [];
    renderResults(r.error);
  });
};
function plOptions() { return (ST?.playlists || []).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join(''); }
function renderResults(err) {
  if (!opResults.length) { $('#opResults').innerHTML = `<div class="empty">${esc(err || 'Nada encontrado.')}</div>`; return; }
  $('#opResults').innerHTML = opResults.map((it, i) => `
    <div class="item" data-i="${i}">
      <img src="${esc(thumbOf(it))}" loading="lazy" alt="">
      <div class="info"><div class="t" title="${esc(it.title)}">${esc(it.title)}</div><div class="m">${it.source === 'local' ? '💾 ' : ''}${esc(it.channel || '')} ${it.duration ? '• ' + esc(it.duration) : ''}</div></div>
      <div class="acts">
        ${it.source === 'yt' ? `<button data-act="preview" title="Ver no YouTube">👁</button>` : ''}
        <button data-act="pl" title="Adicionar a uma playlist">☆</button>
        <button class="primary" data-act="add">+ Fila</button>
      </div>
    </div>`).join('');
}
$('#opResults').onclick = (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const it = opResults[+b.closest('[data-i]').dataset.i];
  if (b.dataset.act === 'add') {
    socket.emit('add', withAlts(it, opResults), $('#opSinger').value.trim(), { top: $('#opTop').checked, duet: $('#opDuet').value.trim() }, (r) => toast(r.error || `Adicionada: ${it.title}`));
  } else if (b.dataset.act === 'preview') {
    window.open(`https://www.youtube.com/watch?v=${it.videoId}`, '_blank');
  } else if (b.dataset.act === 'pl') {
    if (!ST.playlists.length) { toast('Crie uma playlist primeiro (menu Playlists).'); return; }
    const names = ST.playlists.map((p, i) => `${i + 1} - ${p.name}`).join('\n');
    const n = ST.playlists.length === 1 ? 1 : parseInt(prompt(`Adicionar em qual playlist?\n${names}`, '1'), 10);
    const pl = ST.playlists[n - 1]; if (!pl) return;
    socket.emit('playlist:add', { id: pl.id, item: it }); toast(`Adicionada em “${pl.name}”`);
  }
};

// ---------- Reações e microfone ----------
socket.on('react', ({ emoji }) => {
  const f = $('#reactFeed'); f.textContent = (emoji + f.textContent).slice(0, 80);
});
socket.on('micLevel', ({ level, thr, voicedPct }) => {
  const toPct = v => Math.min(100, Math.sqrt(v / 0.3) * 100);
  $('#micBar').style.width = toPct(level) + '%';
  $('#micThr').style.left = toPct(thr) + '%';
  $('#micInfo').textContent = ST?.phase === 'playing' ? `voz em ${voicedPct}% da música` : '';
});
socket.on('devices', (list) => { DEVICES = list; fillDevices(); });
socket.on('toast', toast);

// ---------- Estado ----------
socket.on('state', (s) => { ST = s; render(); });
socket.on('connect_error', () => toast('Sem conexão com o servidor do karaokê.'));

let lastGuestUrl = '';
$('#hostSel').onchange = (e) => setS({ guestHost: e.target.value });
$('#fwBtn').onclick = async () => {
  if (!D || !D.allowFirewall) return toast('Disponível no programa instalado no Windows.');
  toast('O Windows vai pedir permissão de administrador. Clique em “Sim”.');
  const r = await D.allowFirewall();
  toast(r && r.ok ? 'Pronto! Regra do firewall criada. Tente abrir no celular de novo.' : 'Não foi possível criar a regra (permissão negada?).');
};
const PHASE = { idle: 'Aguardando músicas', standby: 'Contagem para o próximo', playing: 'Tocando', result: 'Mostrando a nota', podium: 'Pódio do torneio', voting: 'Plateia votando', ranking: 'Ranking no telão' };

function render() {
  const s = ST; const F = s.fullSettings;
  applyTheme(F);
  $('#sideEvent').textContent = F.eventName;
  $('#mTitle').textContent = F.eventName;
  $('#mOnline').textContent = `📱 ${s.guestsOnline}`;
  $('#adminInfo').innerHTML = s.adminPin ? `📲 Controlar pelo celular: abra <b>${esc(s.guestUrl)}admin</b> e use o PIN <b>${esc(s.adminPin)}</b>` : '';
  if (s.platform === 'tv') document.body.classList.add('tv');
  $('#onlineChip').textContent = `📱 ${s.guestsOnline} conectado${s.guestsOnline === 1 ? '' : 's'}`;
  $('#guestUrl').textContent = s.guestUrl;
  if (document.activeElement !== $('#hostSel')) {
    const opts = (s.ips || []).map(x => `<option value="${esc(x.address)}">${esc(x.address)} — ${esc(x.name)}${x.virtual ? ' (virtual/VPN)' : ''}</option>`).join('');
    $('#hostSel').innerHTML = `<option value="">Automático</option>` + opts;
    $('#hostSel').value = F.guestHost && (s.ips || []).some(x => x.address === F.guestHost) ? F.guestHost : '';
  }
  if (s.guestUrl !== lastGuestUrl) { lastGuestUrl = s.guestUrl; $('#qrImg').src = '/qr.svg?v=' + Date.now(); }
  $('#phaseChip').textContent = (s.paused ? 'Pausado • ' : '') + PHASE[s.phase];
  const c = s.current;
  $('#nowTitle').textContent = c ? c.item.title : 'Nada tocando';
  $('#nowSinger').textContent = c ? (c.item.auto ? 'Tocando automaticamente' : '🎤 ' + (singerLabel(c.item) || 'sem nome')) : (s.lastResult && s.phase === 'result' ? `Nota de ${s.lastResult.singer}: ${s.lastResult.score}` : '');
  $('#nowThumb').src = c ? thumbOf(c.item) : thumbOf({});
  $('#pitchVal').textContent = c ? (c.pitch > 0 ? '+' : '') + c.pitch : 0;
  const isLocal = c && c.item.source === 'local';
  $('#pUp').disabled = $('#pDown').disabled = !isLocal;
  $('#pitchHint').textContent = isLocal ? '' : 'só p/ músicas do acervo';
  if (document.activeElement !== $('#vol')) { $('#vol').value = F.volume; $('#volVal').textContent = F.volume; }
  $('#btnStartNow').hidden = s.phase !== 'standby';
  $('#btnFinish').disabled = s.phase !== 'playing' || (c && c.item.auto);

  // fila
  $('#queueCount').textContent = s.queue.length ? `(${s.queue.length})` : '';
  const focusedSinger = document.activeElement?.classList?.contains('singer');
  if (!focusedSinger) {
    $('#queueList').innerHTML = s.queue.length ? s.queue.map((q, i) => `
      <div class="item" data-id="${esc(q.id)}">
        <div class="pos">${i + 1}</div>
        <img src="${esc(thumbOf(q))}" alt="">
        <div class="info"><div class="t" title="${esc(q.title)}">${esc(q.title)}</div>
          <input class="singer" value="${esc(q.singer)}" placeholder="quem canta?"> &amp; <input class="singer duet" value="${esc(q.duet || '')}" placeholder="dueto?" style="width:90px"> ${q.clientId ? '<span class="badge">📱</span>' : ''}</div>
        <div class="acts">
          <button data-act="top" title="Para o topo">⤒</button><button data-act="up">↑</button><button data-act="down">↓</button>
          <button data-act="rm" class="danger" title="Remover">✕</button>
        </div>
      </div>`).join('') : '<div class="empty">Fila vazia. Os convidados adicionam músicas pelo QR Code.</div>';
  }

  if (s.phase === 'voting' && s.voting) $('#phaseChip').textContent += ` • ${s.voting.count} voto(s)`;
  renderMessages();
  renderPlaylists();
  renderTournament();
  fillSettings();
}

// ---------- Recados ----------
function renderMessages() {
  const F = ST.fullSettings;
  $('#msgPanel').style.display = F.messagesEnabled ? '' : 'none';
  if (document.activeElement !== $('#msgAuto')) $('#msgAuto').checked = !F.messagesModeration;
  const P = ST.messagesPending || [];
  $('#msgCount').textContent = P.length ? `(${P.length} aguardando)` : '';
  $('#msgApproveAll').hidden = P.length < 2;
  const shown = (ST.messagesShown || []).slice(0, 4);
  $('#msgList').innerHTML = (P.map(m => `<div class="item" data-m="${esc(m.id)}"><div class="info"><div class="t" style="white-space:normal">${esc(m.text)}</div><div class="m">${esc(m.name)} • ${fmtDate(m.at)}</div></div>
      <div class="acts"><button class="primary" data-ma="approve" title="Aprovar">✔</button><button class="danger" data-ma="reject" title="Recusar">✕</button></div></div>`).join('')
    || `<div class="empty" style="padding:10px">${F.messagesModeration ? 'Nenhum recado aguardando aprovação.' : 'Recados aparecem direto no telão (sem aprovação).'}</div>`)
    + (shown.length ? '<div class="muted small" style="margin-top:6px">Últimos exibidos:</div>' + shown.map(m => `<div class="item" data-s="${esc(m.id)}" style="opacity:.75"><div class="info"><div class="t">${esc(m.name)}: ${esc(m.text)}</div></div><div class="acts"><button data-ma="resend" title="Mostrar de novo">↻</button></div></div>`).join('') : '');
}
$('#msgList').onclick = (e) => {
  const b = e.target.closest('[data-ma]'); if (!b) return;
  const row = b.closest('[data-m],[data-s]');
  if (b.dataset.ma === 'approve') socket.emit('msg:approve', row.dataset.m);
  if (b.dataset.ma === 'reject') socket.emit('msg:reject', row.dataset.m);
  if (b.dataset.ma === 'resend') socket.emit('msg:resend', row.dataset.s);
};
$('#msgApproveAll').onclick = () => socket.emit('msg:approveAll');
$('#msgAuto').onchange = (e) => {
  setS({ messagesModeration: !e.target.checked });
  if (e.target.checked && (ST.messagesPending || []).length && confirm('Publicar também os recados que estão aguardando?')) socket.emit('msg:approveAll');
};
$('#opMsgForm').onsubmit = (e) => { e.preventDefault(); const t = $('#opMsg').value.trim(); if (t) { socket.emit('msg:operator', t); $('#opMsg').value = ''; } };

// ---------- Playlists ----------
$('#newPl').onsubmit = (e) => { e.preventDefault(); socket.emit('playlist:create', $('#newPlName').value.trim() || 'Nova playlist'); $('#newPlName').value = ''; };
function renderPlaylists() {
  const pls = ST.playlists;
  $('#plGrid').innerHTML = pls.length ? pls.map(p => `
    <div class="panel" data-pl="${esc(p.id)}">
      <div class="panelHead"><h3>${esc(p.name)} <span class="muted">(${p.items.length})</span></h3>
        <div class="row"><button data-pa="rename">Renomear</button><button class="danger" data-pa="del">Excluir</button></div></div>
      <div class="row" style="margin:8px 0"><button class="primary" data-pa="enqueue">+ Tudo na fila</button><button data-pa="shuffle">🔀 Embaralhar na fila</button></div>
      <div class="list">${p.items.map((it, i) => `<div class="item"><img src="${esc(thumbOf(it))}" alt=""><div class="info"><div class="t">${esc(it.title)}</div></div><div class="acts"><button class="danger" data-pa="rmItem" data-idx="${i}">✕</button></div></div>`).join('') || '<div class="empty">Vazia</div>'}</div>
    </div>`).join('') : '<div class="empty">Nenhuma playlist ainda.</div>';
}
$('#plGrid').onclick = (e) => {
  const b = e.target.closest('button[data-pa]'); if (!b) return;
  const id = b.closest('[data-pl]').dataset.pl; const p = ST.playlists.find(x => x.id === id);
  switch (b.dataset.pa) {
    case 'rename': { const n = prompt('Novo nome:', p.name); if (n) socket.emit('playlist:rename', { id, name: n }); break; }
    case 'del': if (confirm(`Excluir a playlist “${p.name}”?`)) socket.emit('playlist:delete', id); break;
    case 'enqueue': socket.emit('playlist:enqueue', { id }); toast('Playlist adicionada na fila'); break;
    case 'shuffle': socket.emit('playlist:enqueue', { id, shuffle: true }); toast('Playlist embaralhada na fila'); break;
    case 'rmItem': socket.emit('playlist:removeItem', { id, index: +b.dataset.idx }); break;
  }
};

// ---------- Torneio ----------
function tourRank(T) {
  return T.participants.map(p => ({ ...p, n: p.scores.length, avg: p.scores.length ? Math.round(p.scores.reduce((a, b) => a + b.score, 0) / p.scores.length) : 0, best: Math.max(0, ...p.scores.map(s => s.score)) }))
    .sort((a, b) => b.avg - a.avg || b.n - a.n);
}
let tourFormOpen = false;
function renderTournament() {
  const T = ST.tournament;
  const el = $('#tourBody');
  if (el.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return;
  if (!T) {
    el.innerHTML = `
      <div class="panel" style="max-width:640px">
        <p class="muted" style="margin-top:0">Cadastre os participantes. Cada vez que um deles cantar (com o mesmo nome na fila), a nota entra no placar. No fim, o telão mostra o pódio com os 3 primeiros pela média das notas.</p>
        <label>Nome do torneio <input type="text" id="tName" value="Torneio de Karaokê"></label>
        <label style="display:block;margin-top:10px">Participantes (um por linha)<textarea id="tPeople" rows="8" placeholder="Ana\nBruno\nCarla"></textarea></label>
        <div class="row" style="margin-top:10px"><button class="primary" id="tCreate">🏆 Começar torneio</button></div>
      </div>`;
    $('#tCreate').onclick = () => socket.emit('tournament:create', { name: $('#tName').value, participants: $('#tPeople').value.split('\n') });
    return;
  }
  const r = tourRank(T);
  el.innerHTML = `
    <div class="tourGrid">
      <div class="panel">
        <div class="panelHead"><h3>🏆 ${esc(T.name)} ${T.finished ? '<span class="badge">encerrado</span>' : '<span class="badge">em andamento</span>'}</h3></div>
        <table><thead><tr><th>#</th><th>Participante</th><th>Músicas</th><th>Média</th><th>Melhor</th><th></th></tr></thead><tbody>
        ${r.map((p, i) => `<tr><td>${i + 1}º</td><td>${esc(p.name)}</td><td>${p.n}</td><td><b>${p.n ? p.avg : '—'}</b></td><td>${p.n ? p.best : '—'}</td>
          <td><button class="ghost" data-tq="${esc(p.name)}" title="Pôr o nome na busca">🎤</button><button class="ghost danger" data-trm="${esc(p.name)}">✕</button></td></tr>`).join('')}
        </tbody></table>
        <div class="row" style="margin-top:10px"><input type="text" id="tAdd" placeholder="Novo participante"><button id="tAddBtn">Adicionar</button></div>
      </div>
      <div class="panel">
        <h3>Ações</h3>
        <p class="muted small">Dica: clique em 🎤 ao lado de um participante para preencher o nome dele na busca da tela “Ao vivo”.</p>
        <div class="row" style="flex-wrap:wrap">
          ${!T.finished ? '<button class="primary" id="tFinish">🏁 Encerrar e mostrar pódio</button>' : '<button id="tPodium">Mostrar pódio de novo</button>'}
          <button class="danger" id="tClose">Fechar torneio</button>
        </div>
      </div>
    </div>`;
  $('#tAddBtn').onclick = () => { const n = $('#tAdd').value.trim(); if (n) socket.emit('tournament:addParticipant', n); };
  $('#tFinish') && ($('#tFinish').onclick = () => { if (confirm('Encerrar o torneio e mostrar o pódio no telão?')) socket.emit('tournament:finish'); });
  $('#tPodium') && ($('#tPodium').onclick = () => socket.emit('tournament:showPodium'));
  $('#tClose').onclick = () => { if (confirm('Fechar o torneio? O placar será apagado.')) socket.emit('tournament:close'); };
  el.querySelectorAll('[data-trm]').forEach(b => b.onclick = () => socket.emit('tournament:removeParticipant', b.dataset.trm));
  el.querySelectorAll('[data-tq]').forEach(b => b.onclick = () => { $('#opSinger').value = b.dataset.tq; $('[data-view=live]').click(); $('#opQ').focus(); });
}

// ---------- Fotos ----------
function loadPhotos() {
  socket.emit('photos', (list) => {
    $('#photoGrid').innerHTML = list.length ? list.map(p => `
      <div class="ph"><a href="${esc(p.url)}" target="_blank"><img src="${esc(p.url)}" loading="lazy" alt=""></a>
        <div><span><b>${esc(p.singer)}</b> ${p.score != null ? '• ' + p.score : ''}<br><small class="muted">${fmtDate(p.at)}</small></span>
        <span><a href="${esc(p.url)}" download><button>⬇</button></a><button class="danger" data-del="${esc(p.id)}">✕</button></span></div></div>`).join('') : '<div class="empty">As fotos aparecem aqui depois que alguém cantar (com a foto automática ligada).</div>';
  });
}
$('#photoGrid').onclick = (e) => { const b = e.target.closest('[data-del]'); if (b && confirm('Apagar esta foto?')) { socket.emit('photo:delete', b.dataset.del); setTimeout(loadPhotos, 200); } };
$('#openPhotosFolder').onclick = () => D ? D.openPhotosFolder() : toast('Disponível no programa instalado.');

// ---------- Estatísticas ----------
function barChart(values, labels, color) {
  const W = 600, H = 190, pad = 22, max = Math.max(1, ...values);
  const bw = (W - pad) / values.length;
  const rw = Math.min(bw - 4, 48);
  const bars = values.map((v, i) => {
    const h = (H - 40) * v / max;
    return `<rect x="${pad + i * bw + (bw - rw) / 2}" y="${H - 20 - h}" width="${rw}" height="${h}" rx="3" fill="${color}"><title>${labels[i]}: ${v}</title></rect>
      ${v ? `<text x="${pad + i * bw + bw / 2}" y="${H - 24 - h}" font-size="10" fill="#ddd" text-anchor="middle">${v}</text>` : ''}
      <text x="${pad + i * bw + bw / 2}" y="${H - 6}" font-size="10" fill="#a99fcc" text-anchor="middle">${labels[i]}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}</svg>`;
}
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
function loadStats() {
  socket.emit('stats', (st) => {
    const cur = st.parties.find(p => p.id === st.currentPartyId) || st.parties[0];
    const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#ff2e88';
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffd23f';
    const card = (k, v, s = '') => `<div class="card"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
    const hrs = [...Array(24).keys()].map(h => h + 'h');
    $('#statsBody').innerHTML = `
      <h3>Resumo da festa atual: ${esc(cur.name)}</h3>
      <div class="cards">
        ${card('Músicas cantadas', cur.songs)}
        ${card('Música campeã', cur.champion ? esc(cur.champion.title.slice(0, 40)) : '—', cur.champion ? `${cur.champion.count}x` : '')}
        ${card('Horário de pico', cur.peakHour !== null ? `${cur.peakHour}h–${cur.peakHour + 1}h` : '—')}
        ${card('Celulares conectados', cur.phones)}
        ${card('Melhor nota', cur.best ? cur.best.score : '—', cur.best ? esc(cur.best.singer + ' • ' + cur.best.title.slice(0, 30)) : '')}
        ${card('Quem mais cantou', cur.topSinger ? esc(cur.topSinger.name) : '—', cur.topSinger ? cur.topSinger.count + ' músicas' : '')}
        ${card('Nota média', cur.avgScore ?? '—')}
        ${card('Fotos', cur.photos)}
      </div>
      ${singersHtml(cur.singers, st.singersAll)}
      <div class="charts">
        <div class="panel chart"><h3>Músicas por horário (festa atual)</h3>${barChart(cur.hours, hrs, primary)}</div>
        <div class="panel chart"><h3>Horários de pico (geral)</h3>${barChart(st.byHour, hrs, accent)}</div>
        <div class="panel chart"><h3>Dias mais movimentados (geral)</h3>${barChart(st.byWeekday, WD, primary)}</div>
        <div class="panel chart"><h3>Festas (músicas por festa)</h3>${barChart(st.parties.slice(0, 12).reverse().map(p => p.songs), st.parties.slice(0, 12).reverse().map(p => new Date(p.startedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })), accent)}</div>
      </div>
      <div class="charts">
        <div class="panel"><h3>🏅 Ranking das mais cantadas (${st.total} no total)</h3>
          <table><thead><tr><th>#</th><th>Música</th><th>Vezes</th><th>Melhor nota</th></tr></thead><tbody>
          ${st.ranking.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.title)}</td><td>${r.count}</td><td>${r.best || '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Ainda sem dados</td></tr>'}
          </tbody></table></div>
        <div class="panel"><h3>🎉 Histórico de festas</h3>
          <table><thead><tr><th>Festa</th><th>Músicas</th><th>Campeã</th><th>Pico</th><th>📱</th></tr></thead><tbody>
          ${st.parties.map(p => `<tr><td>${esc(p.name)}</td><td>${p.songs}</td><td>${p.champion ? esc(p.champion.title.slice(0, 30)) : '—'}</td><td>${p.peakHour !== null ? p.peakHour + 'h' : '—'}</td><td>${p.phones}</td></tr>`).join('')}
          </tbody></table></div>
      </div>`;
  });
}
function singersHtml(party, all) {
  const medal = (ic, t, e, v) => `<div class="card"><div class="k">${ic} ${t}</div><div class="v">${e ? esc(e.name) : '—'}</div>${e ? `<div class="s">${v(e)}</div>` : ''}</div>`;
  const M = (party && party.medals) || {};
  const table = (r, title) => `<div class="panel"><h3>${title}</h3><table><thead><tr><th>#</th><th>Cantor</th><th>Músicas</th><th>Duetos</th><th>Maior nota</th><th>Média</th><th>Reações</th></tr></thead><tbody>
    ${(r && r.singers.length ? r.singers.slice(0, 30).map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.songs}</td><td>${p.duets}</td><td><b>${p.best ?? '—'}</b></td><td>${p.avg ?? '—'}</td><td>${p.reactions}</td></tr>`).join('') : '<tr><td colspan="7" class="muted">Ainda sem dados</td></tr>')}
    </tbody></table></div>`;
  return `<div class="viewHead" style="margin-top:6px"><h3 style="margin:0">🏅 Ranking de cantores</h3><button class="primary" id="showRanking">Mostrar ranking no telão</button></div>
    <div class="cards">
      ${medal('🥇', 'Maior nota', M.bestScore, e => `${e.best} pts • ${esc(e.bestTitle.slice(0, 30))}`)}
      ${medal('🎤', 'Quem mais cantou', M.mostSongs, e => `${e.songs} música(s)`)}
      ${medal('❤️', 'Mais reações', M.mostReactions, e => `${e.reactions} reações`)}
      ${medal('⭐', 'Melhor média (2+ músicas)', M.bestAvg, e => `${e.avg} pts`)}
    </div>
    <div class="charts">${table(party, 'Festa atual')}${table(all, 'Todas as festas')}</div>`;
}
$('#statsBody').addEventListener('click', (e) => { if (e.target.id === 'showRanking') { socket.emit('ranking:show'); toast('Ranking aparece no telão por 20 segundos.'); } });
$('#refreshStats').onclick = loadStats;
$('#newParty').onclick = () => {
  const n = prompt('Nome da nova festa (deixe em branco para usar a data):', '');
  if (n === null) return;
  socket.emit('party:new', n.trim()); setTimeout(loadStats, 300); toast('Nova festa iniciada. O resumo da anterior fica no histórico.');
};

// ---------- Configurações ----------
function fillDevices() {
  const F = ST?.fullSettings || {};
  const opt = (kind, sel) => `<option value="">Padrão do sistema</option>` + DEVICES.filter(d => d.kind === kind).map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === sel ? 'selected' : ''}>${esc(d.label)}</option>`).join('');
  if (document.activeElement !== $('#micSel')) $('#micSel').innerHTML = opt('audioinput', F.micDeviceId);
  if (document.activeElement !== $('#camSel')) $('#camSel').innerHTML = opt('videoinput', F.cameraDeviceId);
}
function fillSettings() {
  const F = ST.fullSettings;
  $$('[data-set]').forEach(el => {
    if (el === document.activeElement) return;
    const v = F[el.dataset.set];
    if (el.type === 'checkbox') el.checked = !!v; else if (el.tagName !== 'SELECT' || el.id === 'autoplaySel' || el.hasAttribute('data-static')) el.value = v ?? '';
  });
  $$('[data-color]').forEach(el => { if (el !== document.activeElement) el.value = F.colors[el.dataset.color]; });
  $$('[data-score]').forEach(el => { if (el !== document.activeElement) el.value = String(F.scoring[el.dataset.score]); });
  $$('[data-photo]').forEach(el => { el.checked = !!F.photo[el.dataset.photo]; });
  if (document.activeElement !== $('#autoplaySel')) {
    $('#autoplaySel').innerHTML = `<option value="">Mais cantadas do histórico</option>` + plOptions();
    $('#autoplaySel').value = F.autoplayPlaylistId || '';
  }
  $('#voteWeightVal').textContent = F.voteWeight;
  $('#logoPrev').src = F.logo || thumbOf({}); $('#bgPrev').src = F.background || thumbOf({});
  fillDevices();
  const L = ST.library || {};
  const unsup = Object.entries(L.unsupportedExt || {}).map(([e, n]) => `${n} ${e}`).join(', ');
  $('#libInfo').innerHTML = L.scanning ? 'Lendo as pastas…' : `<b>${L.total || 0}</b> música(s) prontas: ${L.video || 0} vídeo(s), ${L.cdg || 0} MP3+G, ${L.audio || 0} áudio(s).`
    + (L.converting ? `<br>🔄 Convertendo ${L.converting} arquivo(s)${L.convertingNow ? ` — agora: ${esc(L.convertingNow)}` : ''}.` : '')
    + (L.failed ? `<br>⚠️ ${L.failed} arquivo(s) não puderam ser convertidos.` : '')
    + (unsup ? `<br>Ignorados (formato não suportado): ${esc(unsup)}.` : '');
  $('#folders').innerHTML = F.localFolders.map((f, i) => `<div class="folder"><span class="grow">📁 ${esc(f)}</span><button class="ghost danger" data-rmf="${i}">✕</button></div>`).join('') || '<p class="muted small">Nenhuma pasta adicionada.</p>';
  renderShortcuts();
}
$$('[data-set]').forEach(el => el.addEventListener('change', () => {
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.hasAttribute('data-num')) v = Number(v);
  setS({ [el.dataset.set]: v });
}));
$$('[data-color]').forEach(el => el.addEventListener('change', () => setS({ colors: { [el.dataset.color]: el.value } })));
$$('[data-score]').forEach(el => el.addEventListener('change', () => setS({ scoring: { [el.dataset.score]: el.dataset.score === 'difficulty' ? Number(el.value) : el.value } })));
$$('[data-photo]').forEach(el => el.addEventListener('change', () => setS({ photo: { [el.dataset.photo]: el.checked } })));
$$('[data-clear]').forEach(b => b.onclick = () => setS({ [b.dataset.clear]: '' }));

async function upload(file, kind) {
  if (!file) return;
  const ext = (file.name.split('.').pop() || 'png').toLowerCase();
  const r = await fetch(`/api/upload?kind=${kind}&ext=${ext}&token=${TOKEN}`, { method: 'POST', body: file });
  if (!r.ok) toast('Não foi possível enviar a imagem.'); else toast('Imagem atualizada');
}
$('#logoFile').onchange = (e) => upload(e.target.files[0], 'logo');
$('#bgFile').onchange = (e) => upload(e.target.files[0], 'background');

$('#addFolder').onclick = async () => {
  if (D) {
    const paths = await D.pickFolder();
    if (paths.length) setS({ localFolders: [...new Set([...ST.fullSettings.localFolders, ...paths])] });
  } else { $('#folderManual').hidden = false; }
};
$('#folderAddManual').onclick = () => { const p = $('#folderPath').value.trim(); if (p) setS({ localFolders: [...ST.fullSettings.localFolders, p] }); };
$('#folders').onclick = (e) => { const b = e.target.closest('[data-rmf]'); if (b) setS({ localFolders: ST.fullSettings.localFolders.filter((_, i) => i !== +b.dataset.rmf) }); };
$('#rescan').onclick = () => socket.emit('rescan');
$('#clearHistory').onclick = () => { if (confirm('Apagar todo o histórico, ranking e estatísticas? Isso não pode ser desfeito.')) socket.emit('history:clear'); };

// Atalhos
let recording = null;
function renderShortcuts() {
  if (recording) return;
  const sc = ST.fullSettings.shortcuts;
  $('#shortcuts').innerHTML = Object.keys(SHORTCUT_NAMES).map(a => `<div class="sc"><span>${SHORTCUT_NAMES[a]}</span><button data-sc="${a}">${esc(KEY_LABEL(sc[a] || ''))}</button></div>`).join('');
}
$('#shortcuts').onclick = (e) => {
  const b = e.target.closest('[data-sc]'); if (!b) return;
  recording = b.dataset.sc; window.__recordingShortcut = true;
  b.classList.add('rec'); b.textContent = 'aperte…';
};
document.addEventListener('keydown', (e) => {
  if (!recording) return;
  e.preventDefault();
  const action = recording; recording = null; window.__recordingShortcut = false;
  if (e.code !== 'Escape') {
    const sc = { ...ST.fullSettings.shortcuts };
    for (const k of Object.keys(sc)) if (sc[k] === e.code) sc[k] = ''; // evita duplicado
    sc[action] = e.code;
    setS({ shortcuts: sc });
  }
  renderShortcuts();
}, true);

bindShortcuts(() => ST?.fullSettings?.shortcuts, (c, action) => {
  if (action === 'fullscreen') { $('#fsBtn').click(); return; }
  ctrl(c);
});


// ---------- Importação de músicas ----------
const ACCEPT_ATTR = () => (ST?.acceptExt || []).join(',');
function pickFiles() { const i = $('#importInput'); i.accept = ACCEPT_ATTR(); i.value = ''; i.click(); }
function pickFolder() { const i = $('#importFolderInput'); i.value = ''; i.click(); }
['#importBtn', '#importBtn2'].forEach(s => $(s).onclick = pickFiles);
['#importFolderBtn', '#importFolderBtn2'].forEach(s => $(s).onclick = pickFolder);
$('#openImportDir').onclick = () => D ? socket.emit('openImportDir') : toast(ST.importDir);
$('#importInput').onchange = (e) => uploadFiles([...e.target.files].map(f => ({ file: f, folder: '' })));
$('#importFolderInput').onchange = (e) => uploadFiles([...e.target.files].map(f => ({ file: f, folder: (f.webkitRelativePath || '').split('/').slice(0, -1).join('/') })));

let uploading = false, cancelUpload = false, currentXhr = null;
$('#uploadCancel').onclick = () => { cancelUpload = true; if (currentXhr) currentXhr.abort(); };
async function uploadFiles(list) {
  const ok = new Set(ST?.acceptExt || []);
  const ext = (n) => (n.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  const valid = list.filter(x => ok.has(ext(x.file.name)));
  const skipped = list.length - valid.length;
  if (!valid.length) { toast(skipped ? 'Nenhum arquivo em formato aceito.' : 'Nada para importar.'); return; }
  if (uploading) { toast('Espere a importação atual terminar.'); return; }
  uploading = true; cancelUpload = false;
  const total = valid.reduce((s, x) => s + x.file.size, 0);
  let sent = 0, done = 0, errors = 0;
  $('#uploadBar').hidden = false;
  for (const { file, folder } of valid) {
    if (cancelUpload) break;
    $('#uploadText').textContent = `Importando ${done + 1}/${valid.length}: ${file.name}`;
    const r = await new Promise((resolve) => {
      const x = new XMLHttpRequest(); currentXhr = x;
      x.open('POST', `/api/import?token=${TOKEN}&name=${encodeURIComponent(file.name)}&folder=${encodeURIComponent(folder)}`);
      x.upload.onprogress = (e) => { $('#uploadProg').style.width = (100 * (sent + e.loaded) / total) + '%'; };
      x.onload = () => resolve(x.status === 200);
      x.onerror = x.onabort = () => resolve(false);
      x.send(file);
    });
    sent += file.size; done++; if (!r) errors++;
  }
  currentXhr = null; uploading = false;
  $('#uploadBar').hidden = true; $('#uploadProg').style.width = '0';
  toast(`${done - errors} arquivo(s) importado(s)` + (errors ? `, ${errors} com erro` : '') + (skipped ? `, ${skipped} ignorado(s) por formato` : '') + '. Formatos que precisam de conversão ficam prontos em alguns minutos.');
}

// arrastar e soltar
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; $('#dropZone').classList.add('on'); } });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#dropZone').classList.remove('on'); });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault(); dragDepth = 0; $('#dropZone').classList.remove('on');
  const items = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const out = [];
  const walk = (entry, folder) => new Promise((resolve) => {
    if (entry.isFile) entry.file(f => { out.push({ file: f, folder }); resolve(); }, () => resolve());
    else if (entry.isDirectory) {
      const reader = entry.createReader(); const all = [];
      const read = () => reader.readEntries(async (ents) => {
        if (!ents.length) { for (const en of all) await walk(en, folder ? folder + '/' + entry.name : entry.name); resolve(); }
        else { all.push(...ents); read(); }
      }, () => resolve());
      read();
    } else resolve();
  });
  if (items.length) { for (const it of items) await walk(it, ''); }
  else out.push(...[...e.dataTransfer.files].map(f => ({ file: f, folder: '' })));
  uploadFiles(out);
});
