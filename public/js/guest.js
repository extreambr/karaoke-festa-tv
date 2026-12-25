// Página do convidado (celular): busca, fila, reações e fotos
let clientId = localStorage.getItem('kk_client');
if (!clientId) { clientId = 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('kk_client', clientId); }
let myName = localStorage.getItem('kk_name') || '';
const socket = io({ auth: { role: 'guest', clientId, name: myName } });
let ST = null;
let pendingItem = null;
let lastResultShown = null;
let lastPhotoCount = -1;
let lastTurnWarned = null;
let myLastResult = null, myResT = null;
let myReacts = 0, myReactsUid = null;

function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 3500);
}

// ---------- Nome ----------
function askName() { $('#nameInput').value = myName; $('#nameModal').classList.add('on'); setTimeout(() => $('#nameInput').focus(), 50); }
$('#nameForm').onsubmit = (e) => {
  e.preventDefault();
  myName = $('#nameInput').value.trim().slice(0, 30);
  if (!myName) return;
  localStorage.setItem('kk_name', myName);
  socket.emit('setName', myName);
  $('#meName').textContent = myName;
  $('#nameModal').classList.remove('on');
};
$('#meBtn').onclick = askName;
$('#meName').textContent = myName;
if (!myName) askName();

// ---------- Abas ----------
$$('nav button').forEach(b => b.onclick = () => {
  $$('nav button').forEach(x => x.classList.toggle('on', x === b));
  $$('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'photos') loadPhotos();
  if (window.Lyrics) Lyrics.setActive(b.dataset.tab === 'lyrics');
  window.scrollTo(0, 0);
});

// ---------- Busca ----------
let lastResults = [];
function doSearch(q, fromSuggestion = false) {
  q = q.trim(); if (!q) return;
  $('#q').value = q; $('#q').blur();
  $('#results').innerHTML = '<div class="spinner"></div>';
  socket.emit('search', q, (r) => {
    lastResults = r.items || [];
    if (!lastResults.length) {
      const msg = r.error && !fromSuggestion
        ? `😕 ${esc(r.error)}. Tente de novo em instantes.`
        : `😕 Infelizmente não localizamos <b>“${esc(q)}”</b>.<br>${fromSuggestion ? 'Escolha outra sugestão ou toque em “🔄 Outras sugestões”.' : 'Confira o nome ou tente buscar só pelo nome do artista.'}`;
      $('#results').innerHTML = `<div class="empty">${msg}</div>`;
      if (fromSuggestion) { // tira a sugestão que não deu resultado
        if (!mySugg) mySugg = (ST.suggestions || []).slice();
        mySugg = mySugg.filter(x => x.title !== q); renderSugg();
      }
      return;
    }
    $('#results').innerHTML = lastResults.map((it, i) => `
      <div class="item">
        <img src="${esc(thumbOf(it))}" loading="lazy" alt="">
        <div class="info"><div class="t">${esc(it.title)}</div><div class="m">${esc(it.channel || '')} ${it.duration ? '• ' + esc(it.duration) : ''}</div></div>
        <button class="primary" data-i="${i}">+</button>
      </div>`).join('');
  });
}
$('#searchForm').onsubmit = (e) => { e.preventDefault(); doSearch($('#q').value); };
$('#results').onclick = (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  openAdd({ ...lastResults[+b.dataset.i], fromSearch: true });
};
function openAdd(item) {
  if (!myName) return askName();
  pendingItem = item;
  $('#addTitle').textContent = item.title;
  $('#singerInput').value = myName;
  $('#duetInput').value = '';
  $('#addModal').classList.add('on');
}
$('#addCancel').onclick = () => $('#addModal').classList.remove('on');
$('#addForm').onsubmit = (e) => {
  e.preventDefault();
  const singer = $('#singerInput').value.trim() || myName;
  socket.emit('add', withAlts(pendingItem, pendingItem && pendingItem.fromSearch ? lastResults : null), singer, $('#duetInput').value.trim(), (r) => {
    $('#addModal').classList.remove('on');
    if (r.error) return toast(r.error);
    toast(`Pronto! Você é o ${r.position}º da fila 🎤`);
  });
};
let mySugg = null;            // sugestões geradas por este celular
const seenSugg = new Set();
function currentSugg() { return mySugg || (ST && ST.suggestions) || []; }
function renderSugg() {
  const sg = currentSugg();
  sg.forEach(x => seenSugg.add(x.title));
  $('#sugg').innerHTML = sg.length ? '<span class="muted" style="font-size:13px;width:100%">Sugestões:</span>'
    + sg.slice(0, 12).map((x, i) => `<button data-s="${i}">${x.popular ? '🔥 ' : x.local ? '💾 ' : ''}${esc(x.title)}</button>`).join('')
    + '<button class="primary" id="moreSugg" style="width:100%">🔄 Outras sugestões</button>' : '';
}
$('#sugg').onclick = (e) => {
  if (e.target.id === 'moreSugg') {
    e.target.disabled = true; e.target.textContent = 'Buscando…';
    socket.emit('suggestions:more', [...seenSugg], (list) => { mySugg = list; renderSugg(); });
    return;
  }
  const b = e.target.closest('button[data-s]'); if (!b) return;
  const s = currentSugg()[+b.dataset.s];
  if (s.item) openAdd(s.item); else doSearch(s.query, true);
};

// ---------- Reações ----------
const EMOJIS = ['👏', '🔥', '❤️', '😂', '🎉', '⭐', '😍', '🤘'];
$('#reacts').innerHTML = EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('');
// pointerdown: cada toque conta, mesmo tocando muito rápido (o click perde toques seguidos)
$('#reacts').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button[data-e]'); if (!b) return;
  e.preventDefault();
  socket.emit('react', b.dataset.e);
  if (navigator.vibrate) navigator.vibrate(15);
  myReacts++;
  const f = document.createElement('span'); f.className = 'plus1'; f.textContent = b.dataset.e;
  const r = b.getBoundingClientRect(); f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = r.top + 'px';
  document.body.appendChild(f); setTimeout(() => f.remove(), 900);
  $('#reactHint').textContent = `Você mandou ${myReacts} reaç${myReacts === 1 ? 'ão' : 'ões'} para ${ST && ST.current ? (singerLabel(ST.current.item) || 'quem está cantando') : 'o cantor'}! Continue 🔥`;
});

// ---------- Fotos ----------
function loadPhotos() {
  socket.emit('photos', (list) => {
    $('#photos').innerHTML = list.length ? list.map(p => `
      <a href="${esc(p.url)}" download="karaoke-${esc((p.singer || 'foto').replace(/\s+/g, '-'))}.jpg">
        <img src="${esc(p.url)}" loading="lazy" alt=""><div><b>${esc(p.singer)}</b>${p.score != null ? ' • ' + p.score + ' pts' : ''}</div>
      </a>`).join('') : '<div class="empty" style="grid-column:1/-1">Nenhuma foto ainda.</div>';
  });
}

// ---------- Estado ----------
socket.on('state', (s) => {
  ST = s; applyTheme(s.settings);
  document.title = (s.settings.eventName || 'Karaokê') + ' — Escolha sua música';
  $('#eventName').textContent = s.settings.eventName || 'Karaokê';
  const l = $('#logo'); if (s.settings.logo) { l.src = s.settings.logo; l.hidden = false; } else l.hidden = true;

  // agora
  const c = s.current;
  $('#nowCard').hidden = !c || !['playing', 'standby'].includes(s.phase);
  if (c) {
    $('#nowLbl').textContent = s.phase === 'standby' ? 'Prepare-se! Próximo a cantar' : 'Cantando agora';
    $('#nowTitle').textContent = c.item.title;
    $('#nowSinger').textContent = c.item.auto ? 'Tocando automaticamente' : '🎤 ' + (singerLabel(c.item) || 'Convidado');
  }
  // minha nota
  const r = s.lastResult;
  if (r && s.phase === 'result' && r.historyId !== lastResultShown && r.clientId === clientId) {
    lastResultShown = r.historyId;
    $('#myResult').hidden = false;
    myLastResult = r;
    $('#myResult').innerHTML = `Sua nota em “${esc(r.title)}”<b>${r.score}</b>`
      + (s.settings.photoEnabled ? `<button class="primary" id="myPhotoBtn" style="margin-top:8px">📸 Tirar minha foto com a moldura</button>
         <input type="file" id="myPhotoInput" accept="image/*" capture="user" hidden>` : '')
      + `<button class="ghost" id="myResClose" style="margin-top:6px;font-size:13px">Fechar</button>`;
    clearTimeout(myResT); myResT = setTimeout(() => { $('#myResult').hidden = true; }, 5 * 60 * 1000);
  }
  // reações só quando alguém canta
  $('#reacts').classList.toggle('off', !!(s.phase !== 'playing' || !c || c.item.auto));
  if (c && c.uid !== myReactsUid) { myReactsUid = c.uid; myReacts = 0; }
  if (!myReacts || s.phase !== 'playing') $('#reactHint').textContent = s.phase === 'playing' && c && !c.item.auto ? `Reaja para ${c.item.singer || 'quem está cantando'}! As reações contam na nota.` : 'As reações ficam disponíveis quando alguém estiver cantando.';

  // letra: aba visível só se o operador permitir; aviso quando for a vez da pessoa
  $('#navLyrics').style.display = s.settings.lyricsOnPhone ? '' : 'none';
  $('nav').style.gridTemplateColumns = `repeat(${s.settings.lyricsOnPhone ? 5 : 4}, 1fr)`;
  if (window.Lyrics) Lyrics.onState(s);
  if (s.settings.lyricsOnPhone && s.phase === 'standby' && c && c.item.clientId === clientId && c.uid !== lastTurnWarned) {
    lastTurnWarned = c.uid;
    toast('🎤 É a sua vez! Abra a aba Letra para acompanhar no celular.');
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }
  // votação
  handleVote(s);
  // recados
  $('#msgBox').style.display = s.settings.messagesEnabled ? '' : 'none';
  $('#msgHint').textContent = s.settings.messagesModeration ? 'Ex.: “Essa vai pra Ana ❤️” — o recado aparece depois que o organizador aprovar.' : 'Ex.: “Essa vai pra Ana ❤️”';
  // fotos novas
  if (s.photoCount !== lastPhotoCount) { lastPhotoCount = s.photoCount; if ($('#tab-photos').classList.contains('on')) loadPhotos(); }
  // fila
  const mineCount = s.queue.filter(q => q.clientId === clientId).length;
  $('#qCount').textContent = s.queue.length ? `(${s.queue.length})` : '';
  $('#queue').innerHTML = s.queue.length ? s.queue.map((q, i) => `
    <div class="item ${q.clientId === clientId ? 'mine' : ''}">
      <div class="pos">${i + 1}</div>
      <div class="info"><div class="t">${esc(q.title)}</div><div class="m">🎤 ${esc(singerLabel(q) || '—')}</div></div>
      ${q.clientId === clientId ? `<button class="ghost danger" data-rm="${esc(q.id)}">✕</button>` : ''}
    </div>`).join('') : '<div class="empty">A fila está vazia. Seja o primeiro! 🎤</div>';
  if (mineCount) $('#queue').insertAdjacentHTML('afterbegin', `<p class="muted" style="margin:0 0 6px">Você tem ${mineCount} música(s) na fila (máx. ${s.settings.maxPerGuest}).</p>`);

  // sugestões
  if (!mySugg && !$('#sugg').contains(document.activeElement)) renderSugg();
});
$('#queue').onclick = (e) => { const b = e.target.closest('button[data-rm]'); if (b) socket.emit('removeMine', b.dataset.rm); };
socket.on('disconnect', () => toast('Conexão perdida. Tentando reconectar…'));

// ---------- Votação da plateia ----------
let votedUid = null, voteDismissed = null;
function handleVote(s) {
  const v = s.voting;
  const show = s.phase === 'voting' && v && v.excluded !== clientId && votedUid !== v.uid && voteDismissed !== v.uid;
  if (show && !$('#voteModal').classList.contains('on')) {
    $('#voteWho').textContent = `${singerLabel(s.current.item) || 'Convidado'} — ${s.current.item.title}`;
    $$('#voteStars button').forEach(b => b.classList.remove('on'));
    $('#voteModal').classList.add('on');
    if (navigator.vibrate) navigator.vibrate(60);
  }
  if (!show) $('#voteModal').classList.remove('on');
  if (show && s.phaseEndsAt) $('#voteLeftG').textContent = `${Math.max(0, Math.round((s.phaseEndsAt - s.serverNow) / 1000))}s para votar • ${v.count} voto(s)`;
}
$('#voteStars').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button[data-v]'); if (!b || !ST || !ST.voting) return;
  e.preventDefault();
  const n = +b.dataset.v;
  $$('#voteStars button').forEach(x => x.classList.toggle('on', +x.dataset.v <= n));
  socket.emit('vote', { uid: ST.voting.uid, stars: n });
  votedUid = ST.voting.uid;
  setTimeout(() => { $('#voteModal').classList.remove('on'); toast(`Voto enviado: ${'★'.repeat(n)}`); }, 450);
});
$('#voteSkip').onclick = () => { if (ST && ST.voting) voteDismissed = ST.voting.uid; $('#voteModal').classList.remove('on'); };

// ---------- Recados ----------
$('#msgInput').addEventListener('input', () => { $('#msgLen').textContent = $('#msgInput').value.length; });
$('#msgForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('#msgInput').value.trim(); if (!text) return;
  if (!myName) return askName();
  socket.emit('msg:send', text, (r) => {
    if (r.error) return toast(r.error);
    $('#msgInput').value = ''; $('#msgLen').textContent = 0;
    toast(r.pending ? 'Recado enviado! Aparece no telão depois da aprovação 💬' : 'Recado enviado para o telão! 💬');
  });
};
socket.on('msg:status', (m) => {
  if (m.clientId !== clientId) return;
  toast(m.status === 'approved' ? '✅ Seu recado está aparecendo no telão!' : 'Seu recado não foi aprovado.');
});

// ---------- Foto tirada pelo celular de quem cantou ----------
$('#myResult').addEventListener('click', (e) => {
  if (e.target.id === 'myResClose') { $('#myResult').hidden = true; return; }
  if (e.target.id === 'myPhotoBtn') $('#myPhotoInput').click();
});
$('#myResult').addEventListener('change', async (e) => {
  if (e.target.id !== 'myPhotoInput' || !e.target.files[0] || !myLastResult) return;
  const btn = $('#myPhotoBtn'); if (btn) { btn.disabled = true; btn.textContent = 'Enviando foto…'; }
  try {
    const dataUrl = await framePhoto(e.target.files[0], myLastResult, ST.settings);
    socket.emit('photo:guest', { historyId: myLastResult.historyId, dataUrl }, (r) => {
      if (btn) { btn.disabled = false; btn.textContent = '📸 Tirar outra foto'; }
      toast(r.error || 'Foto enviada! Ela aparece no telão e na aba Fotos 📸');
    });
  } catch (err) { toast('Não consegui usar essa foto.'); if (btn) { btn.disabled = false; btn.textContent = '📸 Tirar minha foto com a moldura'; } }
});

function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function framePhoto(file, res, settings) {
  const url = URL.createObjectURL(file);
  const img = await loadImg(url);
  const portrait = img.naturalHeight > img.naturalWidth;
  const W = portrait ? 900 : 1280, H = portrait ? 1200 : 720;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sc = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  g.drawImage(img, (W - img.naturalWidth * sc) / 2, (H - img.naturalHeight * sc) / 2, img.naturalWidth * sc, img.naturalHeight * sc);
  URL.revokeObjectURL(url);
  const color = settings.frameColor || (settings.colors && settings.colors.primary) || '#ff2e88';
  const bw = 24;
  g.lineWidth = bw * 2; g.strokeStyle = color; g.strokeRect(0, 0, W, H);
  const band = 150;
  const grd = g.createLinearGradient(0, H - band - 60, 0, H);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.85)');
  g.fillStyle = grd; g.fillRect(bw, H - band - 60, W - bw * 2, band + 60 - bw);
  g.fillStyle = '#fff'; g.font = '700 44px system-ui, sans-serif';
  g.fillText((res.singer || '').slice(0, 26), 56, H - 96);
  g.font = '400 26px system-ui, sans-serif'; g.fillStyle = '#ddd';
  g.fillText((res.title || '').slice(0, portrait ? 40 : 60), 56, H - 56);
  g.textAlign = 'right';
  g.font = '900 88px system-ui, sans-serif'; g.fillStyle = (settings.colors && settings.colors.accent) || '#ffd23f';
  g.fillText(String(res.score), W - 56, H - 66);
  g.font = '600 20px system-ui, sans-serif'; g.fillStyle = '#fff';
  g.fillText(`${settings.eventName || ''} • ${new Date().toLocaleDateString('pt-BR')}`, W - 56, H - 38);
  g.textAlign = 'left';
  if (settings.logo) {
    try { const l = await loadImg(settings.logo); const lh = 84, lw = Math.min(240, lh * l.naturalWidth / l.naturalHeight); g.drawImage(l, 48, 44, lw, lh); } catch (e) { /* sem logo */ }
  } else if (settings.eventName) { g.font = '800 32px system-ui, sans-serif'; g.fillStyle = '#fff'; g.fillText(settings.eventName, 52, 78); }
  return c.toDataURL('image/jpeg', 0.86);
}
