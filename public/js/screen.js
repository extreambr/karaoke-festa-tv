// Tela do público: toca os vídeos, mede o microfone, mostra reações, nota, foto e pódio
const socket = io({ auth: { role: 'screen', token: TOKEN } });
let ST = null;             // estado público
let SETTINGS = null;       // configurações completas (vêm no evento 'settings')
let clockOffset = 0;
let current = null;        // { item, uid }
let mode = null;           // 'yt' | 'local'
let ended = false;
let paused = false;
let metrics = { frames: 0, voiced: 0, sum: 0 };
let volume = 80;
let pitch = 0;

const video = $('#local');

function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 5000);
}

// ---------- Ativação (necessária apenas fora do app desktop) ----------
const isTV = QS.get('tv') === '1';
const isDesktop = !!window.desktop || QS.get('desktop') === '1' || isTV;
let activated = isDesktop;
if (isTV) document.body.classList.add('tv');
if (!activated) { $('#activate').style.display = 'flex'; }
$('#activateBtn').onclick = async () => {
  activated = true; $('#activate').style.display = 'none';
  ensureAudioCtx(); initMic(); listDevices();
};

// ---------- YouTube ----------
let yt = null, ytReady = false, pendingYT = null;
window.onYouTubeIframeAPIReady = () => {
  yt = new YT.Player('yt', {
    width: '100%', height: '100%',
    playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, disablekb: 1, fs: 0, origin: location.origin },
    events: {
      onReady: () => { ytReady = true; yt.setVolume(volume); if (pendingYT) { const p = pendingYT; pendingYT = null; playYT(p.videoId, p.start); } },
      onStateChange: (e) => {
        if (mode !== 'yt') return;
        if (e.data === YT.PlayerState.ENDED) songEnded();
        if (e.data === YT.PlayerState.PLAYING && paused) yt.pauseVideo();
        if (e.data === YT.PlayerState.PLAYING && current) ytStartedUid = current.uid;
        sendPos();
      },
      onError: (e) => { if (mode === 'yt' && current) socket.emit('playerError', { uid: current.uid, code: e.data }); },
    },
  });
};
(function loadYT() {
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => toast('Sem internet: só as músicas do seu acervo vão tocar.');
  document.head.appendChild(s);
})();

function playYT(videoId, start = 0) {
  if (!ytReady) { pendingYT = { videoId, start }; return; }
  yt.setVolume(volume);
  yt.loadVideoById({ videoId, startSeconds: start || 0 });
}

// ---------- Áudio local + mudança de tom ----------
let audioCtx = null, mediaSrc = null, shifter = null, workletReady = null;
function ensureAudioCtx() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return workletReady; }
  audioCtx = new AudioContext();
  workletReady = audioCtx.audioWorklet.addModule('/js/pitch-worklet.js').then(() => {
    mediaSrc = audioCtx.createMediaElementSource(video);
    shifter = new AudioWorkletNode(audioCtx, 'pitch-shifter', { outputChannelCount: [2] });
    mediaSrc.connect(shifter).connect(audioCtx.destination);
    setPitch(pitch);
  }).catch(err => { console.error(err); toast('Mudança de tom indisponível neste computador.'); });
  return workletReady;
}
function setPitch(st) {
  pitch = st;
  if (shifter) shifter.parameters.get('ratio').setValueAtTime(Math.pow(2, st / 12), audioCtx.currentTime);
  const b = $('#pitchBadge');
  b.style.display = st ? 'inline-block' : 'none';
  b.textContent = `Tom ${st > 0 ? '+' : ''}${st}`;
}

const cdg = new CDGPlayer($('#cdg'));
let cdgActive = false;
// desenha a letra só enquanto uma música MP3+G toca (poupa o processador da TV)
let cdgRaf = null;
function cdgTick() {
  if (!cdgActive) { cdgRaf = null; return; }
  cdg.update(video.currentTime + 0.05);
  cdgRaf = requestAnimationFrame(cdgTick);
}
function startCdgLoop() { if (!cdgRaf) cdgRaf = requestAnimationFrame(cdgTick); }

async function playLocal(item, start = 0) {
  await ensureAudioCtx();
  cdgActive = false;
  const isCdg = item.kind === 'cdg';
  if (isCdg) {
    try {
      const r = await fetch('/cdg/' + encodeURIComponent(item.localId));
      cdg.load(await r.arrayBuffer());
      cdgActive = true; startCdgLoop();
    } catch (e) { toast('Não consegui ler a letra (.cdg) desta música.'); }
  }
  expectedSrc = '/media/' + encodeURIComponent(item.localId);
  video.src = expectedSrc;
  video.volume = volume / 100;
  video.currentTime = start || 0;
  const audioOnly = item.kind === 'audio' || (item.audioOnly && !isCdg);
  video.style.display = audioOnly || isCdg ? 'none' : 'block';
  $('#cdg').style.display = isCdg ? 'block' : 'none';
  $('#audioViz').style.display = audioOnly ? 'flex' : 'none';
  $('#audioTitle').textContent = item.title;
  try { await video.play(); } catch (e) { console.warn(e); }
}
video.addEventListener('ended', () => { if (mode === 'local') songEnded(); });
let expectedSrc = '';
video.addEventListener('error', () => {
  const err = video.error;
  if (mode !== 'local' || !current || !expectedSrc || !err || err.code === 1) return; // 1 = abortado
  if (!decodeURIComponent(video.currentSrc || '').endsWith(decodeURIComponent(expectedSrc))) return;
  socket.emit('playerError', { uid: current.uid, code: 'arquivo' });
});

let ytWatchdog = null, ytStartedUid = null;
socket.on('notice', (msg) => toast(msg));

// ---------- Qualidade do vídeo na TV ----------
// O YouTube escolhe a resolução pelo tamanho do player. Na TV, o player fica menor e é ampliado,
// para o aparelho decodificar 720p (ou 480p) em vez de 1080p.
function applyTvQuality() {
  const box = $('#yt');
  const q = isTV && ST && ST.settings ? String(ST.settings.tvVideoQuality || '720') : 'auto';
  if (q === 'auto') { ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'transform-origin'].forEach(k => box.style.removeProperty(k)); return; }
  const dpr = window.devicePixelRatio || 1;
  const h = Number(q) / dpr, w = h * 16 / 9;
  const scale = Math.min(innerWidth / w, innerHeight / h);
  Object.assign(box.style, { position: 'absolute', left: '50%', top: '50%', right: 'auto', bottom: 'auto', width: w + 'px', height: h + 'px', transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: 'center center' });
}
window.addEventListener('resize', applyTvQuality);
let lastQ = null;

function stopAll() {
  try { if (ytReady) yt.stopVideo(); } catch (e) { /* ok */ }
  expectedSrc = '';
  video.pause(); video.removeAttribute('src'); video.load();
  video.style.display = 'none'; $('#audioViz').style.display = 'none';
  cdgActive = false; $('#cdg').style.display = 'none';
  $('#yt').style.display = '';
}

// ---------- Reprodução ----------
socket.on('play', ({ item, uid, pitch: p, resumeAt }) => {
  stopAll();
  current = { item, uid }; ended = false; paused = false;
  metrics = { frames: 0, voiced: 0, sum: 0 };
  setPitch(p || 0);
  $('#pausedBadge').style.display = 'none';
  if (item.source === 'local') { mode = 'local'; $('#yt').style.visibility = 'hidden'; playLocal(item, resumeAt); }
  else {
    mode = 'yt'; $('#yt').style.visibility = 'visible'; playYT(item.videoId, resumeAt);
    // se o vídeo não começar em 25 s (bloqueado ou travado), avisa o servidor para tentar outra versão
    clearTimeout(ytWatchdog);
    const myUid = uid;
    ytWatchdog = setTimeout(() => {
      if (current && current.uid === myUid && ytStartedUid !== myUid && !paused) socket.emit('playerError', { uid: myUid, code: 'não carregou' });
    }, 25000);
  }
  render();
});

function songEnded() {
  if (!current || ended) return;
  ended = true;
  socket.emit('ended', { uid: current.uid, metrics });
}

socket.on('control', (c) => {
  switch (c.type) {
    case 'pause': setTimeout(sendPos, 200); paused = true; if (mode === 'yt' && ytReady) yt.pauseVideo(); else video.pause(); $('#pausedBadge').style.display = 'block'; break;
    case 'resume': setTimeout(sendPos, 400); paused = false; if (mode === 'yt' && ytReady) yt.playVideo(); else video.play(); $('#pausedBadge').style.display = 'none'; break;
    case 'restart': if (mode === 'yt' && ytReady) yt.seekTo(0, true); else video.currentTime = 0; metrics = { frames: 0, voiced: 0, sum: 0 }; setTimeout(sendPos, 300); break;
    case 'finish': stopAll(); songEnded(); break;
    case 'pitch':
      if (mode === 'yt') { toast('A mudança de tom funciona só com músicas do seu acervo (o YouTube não permite).'); setPitch(0); }
      else setPitch(c.value);
      break;
    case 'volume': volume = c.value; if (ytReady) yt.setVolume(volume); video.volume = volume / 100; break;
  }
});

// ---------- Posição para a letra no celular ----------
function currentPos() {
  try { return mode === 'yt' ? (ytReady ? yt.getCurrentTime() : 0) : video.currentTime; } catch (e) { return 0; }
}
function isStalled() {
  try {
    if (mode === 'yt') { const s = ytReady ? yt.getPlayerState() : -1; return s !== 1; } // 1 = tocando
    return video.paused || video.readyState < 3 || video.seeking;
  } catch (e) { return false; }
}
function sendPos() {
  if (!current || ended || !ST || ST.phase !== 'playing') return;
  // carregando/travado conta como pausado, para o celular não passar na frente
  socket.emit('pos', { uid: current.uid, t: currentPos(), paused: paused || isStalled() });
}
setInterval(sendPos, 500);
video.addEventListener('waiting', sendPos); video.addEventListener('playing', sendPos); video.addEventListener('seeked', sendPos);

// ---------- Microfone e pontuação ----------
let micStream = null, micAnalyser = null, micBuf = null, micDevice = null, lastLevelSent = 0;
async function initMic() {
  const want = SETTINGS?.micDeviceId || '';
  if (micStream && micDevice === want) return;
  if (micStream) micStream.getTracks().forEach(t => t.stop());
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: want ? { exact: want } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    micDevice = want;
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(micStream);
    micAnalyser = ctx.createAnalyser(); micAnalyser.fftSize = 2048;
    micBuf = new Float32Array(micAnalyser.fftSize);
    src.connect(micAnalyser);
    listDevices();
  } catch (e) {
    micStream = null; micAnalyser = null;
    console.warn('Microfone indisponível', e);
  }
}
function threshold() {
  const s = Number(SETTINGS?.micSensitivity || 5);
  return 0.04 * Math.pow(1.3, 5 - s);
}
setInterval(() => {
  if (!micAnalyser) return;
  micAnalyser.getFloatTimeDomainData(micBuf);
  let sum = 0; for (let i = 0; i < micBuf.length; i++) sum += micBuf[i] * micBuf[i];
  const rms = Math.sqrt(sum / micBuf.length);
  const thr = threshold();
  if (ST && ST.phase === 'playing' && !paused && current && !ended) {
    metrics.frames++; metrics.sum += rms;
    if (rms > thr) metrics.voiced++;
  }
  const t = performance.now();
  if (t - lastLevelSent > 200) { lastLevelSent = t; socket.emit('micLevel', { level: rms, thr, voicedPct: metrics.frames ? Math.round(100 * metrics.voiced / metrics.frames) : 0 }); }
}, 50);

async function listDevices() {
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    socket.emit('devices', list.filter(d => d.kind === 'audioinput' || d.kind === 'videoinput').map(d => ({ kind: d.kind, deviceId: d.deviceId, label: d.label || (d.kind === 'audioinput' ? 'Microfone' : 'Câmera') })));
  } catch (e) { /* sem permissão */ }
}
navigator.mediaDevices?.addEventListener?.('devicechange', listDevices);

// ---------- Foto do cantor ----------
let logoImg = null;
async function takePhoto(res) {
  let stream;
  try {
    const cam = SETTINGS?.cameraDeviceId || '';
    stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: cam ? { exact: cam } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) { return; } // sem câmera: segue sem foto
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream;
  await v.play().catch(() => {});
  await new Promise(r => setTimeout(r, 700));
  // contagem regressiva
  const pc = $('#photoCount'); pc.style.display = 'flex';
  for (const n of ['📸 Sorria!', '3', '2', '1']) { pc.textContent = n; await new Promise(r => setTimeout(r, 750)); }
  pc.style.display = 'none';
  const c = $('#photoCanvas'), g = c.getContext('2d');
  const W = c.width, H = c.height;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
  const sc = Math.max(W / vw, H / vh);
  g.save(); g.translate(W, 0); g.scale(-1, 1); // espelhado, como uma selfie
  g.drawImage(v, (W - vw * sc) / 2, (H - vh * sc) / 2, vw * sc, vh * sc);
  g.restore();
  stream.getTracks().forEach(t => t.stop());
  const flash = $('#flash'); flash.style.transition = 'none'; flash.style.opacity = 1;
  requestAnimationFrame(() => { flash.style.transition = 'opacity .7s'; flash.style.opacity = 0; });

  if (SETTINGS?.photo?.frame !== false) {
    const color = SETTINGS?.frameColor || SETTINGS?.colors?.primary || '#ff2e88';
    const bw = 26;
    g.lineWidth = bw * 2; g.strokeStyle = color; g.strokeRect(0, 0, W, H);
    const band = 130;
    const grd = g.createLinearGradient(0, H - band - 60, 0, H);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.85)');
    g.fillStyle = grd; g.fillRect(bw, H - band - 60, W - bw * 2, band + 60 - bw);
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    g.font = '700 46px Segoe UI, sans-serif';
    g.fillText((res.singer || 'Cantor').slice(0, 28), 60, H - 92);
    g.font = '400 28px Segoe UI, sans-serif';
    g.fillStyle = '#ddd';
    g.fillText((res.title || '').slice(0, 60), 60, H - 52);
    g.textAlign = 'right';
    g.font = '900 92px Segoe UI, sans-serif'; g.fillStyle = SETTINGS?.colors?.accent || '#ffd23f';
    g.fillText(String(res.score), W - 60, H - 60);
    g.font = '600 22px Segoe UI, sans-serif'; g.fillStyle = '#fff';
    g.fillText(`${SETTINGS?.eventName || ''} • ${new Date().toLocaleDateString('pt-BR')}`, W - 60, H - 36);
    g.textAlign = 'left';
    if (logoImg && logoImg.complete && logoImg.naturalWidth) {
      const lh = 90, lw = Math.min(260, lh * logoImg.naturalWidth / logoImg.naturalHeight);
      g.drawImage(logoImg, 50, 46, lw, lh);
    } else if (SETTINGS?.eventName) {
      g.font = '800 34px Segoe UI, sans-serif'; g.fillStyle = '#fff';
      g.fillText(SETTINGS.eventName, 56, 80);
    }
  }
  const dataUrl = c.toDataURL('image/jpeg', 0.88);
  socket.emit('photo', { historyId: res.historyId, dataUrl });
  const img = $('#resPhoto'); img.src = dataUrl; img.style.display = 'block';
}

socket.on('result', async (res) => {
  stopAll();
  current = null;
  $('#resPhoto').style.display = 'none';
  $('#resSinger').textContent = res.singer ? `🎤 ${res.singer}` : '';
  $('#resSong').textContent = res.title;
  $('#resMsg').textContent = '';
  $('#resStars').textContent = '';
  $('#resVote').textContent = res.vote ? `Plateia: ${String(res.vote.avg).replace('.', ',')} ⭐ (${res.vote.count} voto${res.vote.count > 1 ? 's' : ''})` : '';
  // contagem animada
  const el = $('#resScore'); const t0 = performance.now(); const dur = 2200;
  await new Promise(resolve => {
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(res.score * e);
      if (k < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  const stars = Math.round(res.score / 20);
  $('#resStars').textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  $('#resMsg').textContent = SCORE_MSG(res.score);
  if (res.takePhoto && !isTV) setTimeout(() => takePhoto(res), 600);
  if (res.takePhoto && isTV) $('#resPhotoHint').style.display = 'block';
});

// ---------- Reações ----------
socket.on('react', ({ emoji, name }) => {
  if ($('#reactions').childElementCount > (isTV ? 20 : 70)) return; // tela cheia de emojis: conta, mas não desenha mais
  const el = document.createElement('div'); el.className = 'rx';
  el.style.left = (5 + Math.random() * 85) + 'vw';
  el.style.animationDuration = (2.6 + Math.random() * 1.4) + 's';
  el.innerHTML = `${esc(emoji)}${name ? `<small>${esc(name)}</small>` : ''}`;
  $('#reactions').appendChild(el);
  setTimeout(() => el.remove(), 4200);
});

// ---------- Estado / renderização ----------
socket.on('settings', (s) => {
  SETTINGS = s;
  if (activated && !isTV) initMic();
});
socket.on('state', (s) => {
  ST = s; clockOffset = s.serverNow - Date.now();
  volume = s.settings.volume ?? volume;
  render();
});

let lastLogo = '';
function render() {
  if (!ST) return;
  const s = ST.settings;
  applyTheme(s);
  if (s.tvVideoQuality !== lastQ) { lastQ = s.tvVideoQuality; applyTvQuality(); }
  if (s.logo !== lastLogo) {
    lastLogo = s.logo;
    const l = $('#logo'); if (s.logo) { l.src = s.logo; l.hidden = false; logoImg = new Image(); logoImg.src = s.logo; } else { l.hidden = true; logoImg = null; }
  }
  $('#eventName').textContent = s.eventName || '';
  $('#qrBox').style.display = s.showQR ? 'block' : 'none';
  const phase = ST.phase;
  document.body.classList.toggle('playing', phase === 'playing');
  for (const id of ['idle', 'standby', 'result', 'podium', 'voting', 'ranking']) $('#' + id).classList.toggle('show', phase === id);

  // Faixa inferior
  if (ST.current) {
    const it = ST.current.item;
    $('#nowLine').innerHTML = it.auto ? `🎵 ${esc(it.title)}` : `🎤 <b>${esc(singerLabel(it) || 'Convidado')}</b> — ${esc(it.title)}`;
    $('#rxCount').textContent = `❤️ ${ST.current.reactions || 0} reações`;
  }
  const nexts = ST.queue.slice(0, 3).map(q => `${singerLabel(q) || '—'} (${q.title.slice(0, 30)})`);
  $('#nextLine').textContent = nexts.length ? 'A seguir: ' + nexts.join('  •  ') : 'Fila vazia — leia o QR Code e escolha sua música!';

  if (phase === 'idle') {
    $('#idleLabel').textContent = s.eventName || 'Karaokê';
    $('#idleUrl').textContent = ST.guestUrl.replace(/^http:\/\//, '').replace(/\/$/, '');
    const sg = ST.suggestions || [];
    $('#idleSugg').style.display = sg.length ? '' : 'none';
    $('#idleSugg ul').innerHTML = sg.slice(0, 6).map(x => `<li>${esc(x.title)}</li>`).join('');
    const pop = sg.filter(x => x.popular);
    $('#idleRank').style.display = pop.length ? '' : 'none';
    $('#idleRank ol').innerHTML = pop.slice(0, 5).map(x => `<li>${esc(x.title)}</li>`).join('');
  }
  if (phase === 'standby' && ST.current) {
    $('#sbSinger').textContent = singerLabel(ST.current.item) || 'Convidado';
    $('#sbSong').textContent = ST.current.item.title;
    $('#sbBoard').innerHTML = boardHtml(5);
  }
  if (phase === 'podium') renderPodium();
  if (phase === 'voting' && ST.current) {
    $('#voteSinger').textContent = '🎤 ' + (singerLabel(ST.current.item) || 'Convidado');
    $('#voteSong').textContent = ST.current.item.title;
    $('#voteCount').textContent = ST.voting ? ST.voting.count : 0;
  }
  if (phase === 'ranking' && ST.rankingShow) renderRanking(ST.rankingShow);
}

function tourRanking() {
  const T = ST.tournament; if (!T) return [];
  return T.participants.map(p => ({ name: p.name, n: p.scores.length, avg: p.scores.length ? Math.round(p.scores.reduce((a, b) => a + b.score, 0) / p.scores.length) : 0 }))
    .sort((a, b) => b.avg - a.avg || b.n - a.n);
}
function boardHtml(limit) {
  const T = ST.tournament; if (!T || !T.active) return '';
  const r = tourRanking().slice(0, limit);
  return `<div class="label" style="margin-bottom:1vh">🏆 ${esc(T.name)}</div>` + r.map((p, i) => `<div class="r"><b>${i + 1}º</b><span class="grow">${esc(p.name)}</span><span>${p.n ? p.avg + ' pts' : '—'}</span></div>`).join('');
}
function renderPodium() {
  const T = ST.tournament;
  $('#podName').textContent = T ? T.name : 'Torneio';
  const r = tourRanking().filter(p => p.n > 0);
  const order = [1, 0, 2];
  $('#stands').innerHTML = order.map(i => r[i] ? `<div class="stand p${i + 1}"><div class="who">${esc(r[i].name)}</div><div class="pts">${r[i].avg} pts</div><div class="block">${i + 1}º</div></div>` : '').join('');
}

function renderRanking(r) {
  const M = r.medals || {};
  const card = (ic, t, e, v) => `<div class="medal"><div class="ic">${ic}</div><div class="t">${t}</div><div class="n">${e ? esc(e.name) : '—'}</div><div class="v">${e ? v(e) : ''}</div></div>`;
  $('#medals').innerHTML = card('🥇', 'Maior nota', M.bestScore, e => `${e.best} pts`) + card('🎤', 'Mais cantou', M.mostSongs, e => `${e.songs} música${e.songs > 1 ? 's' : ''}`)
    + card('❤️', 'Mais reações', M.mostReactions, e => `${e.reactions} reações`) + card('⭐', 'Melhor média', M.bestAvg, e => `${e.avg} pts de média`);
  $('#rankBoard').innerHTML = (r.singers || []).slice(0, 6).map((p, i) => `<div class="r"><b>${i + 1}º</b><span class="grow">${esc(p.name)}</span><span>${p.best ?? '—'} pts • ${p.songs} música${p.songs > 1 ? 's' : ''}</span></div>`).join('');
}

// ---------- Recados ----------
const msgQueue = []; let msgShowing = false;
socket.on('message', (m) => { msgQueue.push(m); if (msgQueue.length > 30) msgQueue.shift(); nextMsg(); });
function nextMsg() {
  if (msgShowing || !msgQueue.length) return;
  const m = msgQueue.shift(); msgShowing = true;
  const el = $('#msgBanner');
  el.innerHTML = `💬 <b>${esc(m.name)}:</b> ${esc(m.text)}`;
  el.classList.add('show');
  const secs = Math.min(14, 6 + m.text.length / 15);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => { msgShowing = false; nextMsg(); }, 800); }, secs * 1000);
}

// contador da espera
setInterval(() => {
  if (!ST || !ST.phaseEndsAt) return;
  const left = Math.max(0, Math.ceil((ST.phaseEndsAt - (Date.now() + clockOffset)) / 1000));
  if (ST.phase === 'standby') $('#sbCount').textContent = left;
  if (ST.phase === 'voting') $('#voteLeft').textContent = left;
}, 200);

// esconde o cursor parado
let curT; document.addEventListener('mousemove', () => { document.body.classList.remove('hide-cursor'); clearTimeout(curT); curT = setTimeout(() => document.body.classList.add('hide-cursor'), 2500); });

// atalhos
bindShortcuts(() => SETTINGS?.shortcuts, (ctrl, action) => {
  if (action === 'fullscreen') { if (window.desktop) window.desktop.toggleFullscreen(); else if (!document.fullscreenElement) document.documentElement.requestFullscreen(); else document.exitFullscreen(); return; }
  socket.emit('control', ctrl);
});

// No desktop, já inicia microfone/áudio
if (activated && !isTV) { initMic(); listDevices(); }

// ---------- Foto enviada pelo celular de quem cantou ----------
socket.on('guestPhoto', (ph) => {
  if (!ST || ST.phase !== 'result') return;
  $('#resPhotoHint').style.display = 'none';
  const img = $('#resPhoto'); img.src = ph.url; img.style.display = 'block';
});

// ---------- Organizador (PIN) e controle remoto da TV ----------
let ADMIN = null;
socket.on('admin', (a) => { ADMIN = a; renderAdmin(); });
function renderAdmin() {
  if (!ADMIN) return;
  const url = ADMIN.url.replace(/^http:\/\//, '');
  $('#adminLine').innerHTML = `🎛️ Organizador: <b>${esc(url)}</b> • PIN <b>${esc(ADMIN.pin)}</b>`;
  $('#tvMenuAdmin').innerHTML = `Pelo celular, abra <b>${esc(url)}</b><br>e digite o PIN <span class="pin">${esc(ADMIN.pin)}</span>`;
}
const MENU = ['playPause', 'skip', 'ranking', 'qr', 'close'];
let menuOpen = false, menuIdx = 0;
function showMenu(on) {
  menuOpen = on; $('#tvMenu').classList.toggle('show', on);
  if (on) { menuIdx = 0; paintMenu(); }
}
function paintMenu() { $$('#tvMenu [data-act]').forEach((b, i) => b.classList.toggle('focus', i === menuIdx)); }
function runMenu(act) {
  if (act === 'playPause') socket.emit('control', { type: 'playPause' });
  if (act === 'skip') socket.emit('control', { type: 'skip' });
  if (act === 'ranking') socket.emit('screen:ranking');
  if (act === 'qr') socket.emit('control', { type: 'toggleQR' });
  showMenu(false);
}
$$('#tvMenu [data-act]').forEach((b, i) => b.onclick = () => runMenu(b.dataset.act));
// chamadas pelo app Android (teclas de mídia, Menu e Voltar do controle remoto)
window.tvKey = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
window.tvBack = () => { if (menuOpen) { showMenu(false); return true; } return false; };
if (isTV) {
  document.addEventListener('keydown', (e) => {
    const k = e.key;
    if (menuOpen) {
      if (k === 'ArrowDown' || k === 'ArrowRight') { menuIdx = (menuIdx + 1) % MENU.length; paintMenu(); }
      else if (k === 'ArrowUp' || k === 'ArrowLeft') { menuIdx = (menuIdx + MENU.length - 1) % MENU.length; paintMenu(); }
      else if (k === 'Enter' || k === ' ') runMenu(MENU[menuIdx]);
      else if (k === 'Escape' || k === 'Backspace' || k === 'GoBack' || k === 'BrowserBack') showMenu(false);
      e.preventDefault(); return;
    }
    if (k === 'Enter' || k === 'ContextMenu' || k === 'Menu' || k === 'ArrowUp' || k === 'ArrowDown') { showMenu(true); e.preventDefault(); return; }
    if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause') { socket.emit('control', { type: 'playPause' }); e.preventDefault(); }
    if (k === 'MediaFastForward' || k === 'MediaTrackNext') { socket.emit('control', { type: 'skip' }); e.preventDefault(); }
    if (k === 'MediaRewind' || k === 'MediaTrackPrevious') { socket.emit('control', { type: 'restart' }); e.preventDefault(); }
  }, true);
}
