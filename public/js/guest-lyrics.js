// Letra no celular: toca o mesmo vídeo/CDG do telão, sincronizado e mudo por padrão
window.Lyrics = (() => {
  let active = false;
  let cur = null;                 // { uid, item }
  let base = { t: 0, at: 0, paused: false };
  let muted = true;
  let yt = null, ytReady = false, ytApiLoading = false, ytPending = null;
  const video = $('#lyVideo');
  const canvas = $('#lyCdg');
  const cdg = new CDGPlayer(canvas);
  let cdgOn = false;

  const expected = () => base.paused ? base.t : base.t + (Date.now() - base.at) / 1000;

  function show(which) {
    $('#lyYT').style.display = which === 'yt' ? 'block' : 'none';
    video.style.display = which === 'video' ? 'block' : 'none';
    canvas.style.display = which === 'cdg' ? 'block' : 'none';
    $('#lyMsg').style.display = which === 'msg' ? 'flex' : 'none';
    $('#lyShield').style.display = which === 'yt' ? 'block' : 'none';
  }
  function msg(text) { $('#lyMsg').textContent = text; show('msg'); }

  function updateMuteBtn() {
    $('#lyMute').textContent = muted ? '🔇 Sem som (toque para ouvir)' : '🔊 Com som (toque para silenciar)';
    $('#lyMute2').textContent = muted ? '🔇' : '🔊';
  }

  // ---------- YouTube ----------
  function loadYT() {
    if (window.YT && window.YT.Player) return createYT();
    if (ytApiLoading) return;
    ytApiLoading = true;
    window.onYouTubeIframeAPIReady = createYT;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  }
  function createYT() {
    if (yt) return;
    yt = new YT.Player('lyYT', {
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, mute: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, disablekb: 1, fs: 0 },
      events: {
        onReady: () => { ytReady = true; if (ytPending) { const v = ytPending; ytPending = null; startYT(v); } },
        onError: () => msg('Este vídeo não abre no celular. Acompanhe pelo telão 🙂'),
      },
    });
  }
  function startYT(videoId) {
    if (!ytReady) { ytPending = videoId; loadYT(); return; }
    show('yt');
    muted ? yt.mute() : yt.unMute();
    yt.loadVideoById({ videoId, startSeconds: Math.max(0, target() + seekLead.yt) });
    lastSeek = performance.now(); checkAfterSeek = lastSeek;
  }

  // ---------- Início / parada ----------
  async function start() {
    if (!cur || !active) return;
    const it = cur.item;
    $('#lyTitle').textContent = it.title;
    $('#lySinger').textContent = it.auto ? '' : '🎤 ' + (it.singer || 'Convidado');
    cdgOn = false;
    if (it.source === 'yt') { video.pause(); startYT(it.videoId); return; }
    if (ytReady) try { yt.stopVideo(); } catch (e) { /* ok */ }
    if (it.kind === 'audio') { video.removeAttribute('src'); msg('Esta música não tem letra na tela 🎶'); return; }
    video.muted = muted;
    video.src = '/media/' + encodeURIComponent(it.localId);
    video.currentTime = Math.max(0, target());
    video.playbackRate = 1; rate = 1;
    if (it.kind === 'cdg') {
      try { const r = await fetch('/cdg/' + encodeURIComponent(it.localId)); cdg.load(await r.arrayBuffer()); cdgOn = true; show('cdg'); }
      catch (e) { msg('Não consegui carregar a letra.'); }
    } else show('video');
    video.play().catch(() => {});
  }
  function stop(text) {
    cur = null; cdgOn = false;
    try { if (ytReady) yt.stopVideo(); } catch (e) { /* ok */ }
    video.pause(); video.removeAttribute('src'); video.load();
    $('#lyTitle').textContent = 'Letra'; $('#lySinger').textContent = '';
    msg(text || 'A letra aparece aqui quando a próxima música começar 🎤');
  }

  // ---------- Sincronia ----------
  // Correção fina: em vez de pular (que trava e atrasa mais), acelera ou desacelera um pouco
  // até alcançar o telão. Só pula quando a diferença é grande, já compensando o tempo do pulo.
  let rtt = 0.1;                         // ida e volta até o computador (s)
  let offset = Number(localStorage.getItem('kk_lyr_offset') || 0); // ajuste manual (s)
  let seekLead = { yt: 0.8, video: 0.25 };
  let lastSeek = 0, checkAfterSeek = null, rate = 1;
  function ping() {
    const t0 = performance.now();
    socket.timeout(3000).emit('lyrics:ping', (err) => { if (!err) rtt = rtt * 0.6 + ((performance.now() - t0) / 1000) * 0.4; });
  }
  setInterval(() => { if (active) ping(); }, 5000);
  const target = () => expected() + offset;

  function setRate(r) {
    if (r === rate) return;
    rate = r;
    try { if (cur.item.source === 'yt') yt.setPlaybackRate(r); else video.playbackRate = r; } catch (e) { /* ok */ }
  }

  setInterval(() => {
    if (!active || !cur) return;
    const want = target();
    const isYT = cur.item.source === 'yt';
    let pos, playing, buffering;
    try {
      if (isYT) {
        if (!ytReady) return;
        const st = yt.getPlayerState();
        if (base.paused) { if (st === 1) yt.pauseVideo(); setRate(1); if (Math.abs(yt.getCurrentTime() - want) > 0.3) yt.seekTo(want, true); return; }
        if (st === 2 || st === 5 || st === -1) { yt.playVideo(); return; }
        playing = st === 1; buffering = st === 3; pos = yt.getCurrentTime();
      } else {
        if (!video.src) return;
        if (base.paused) { if (!video.paused) video.pause(); setRate(1); if (Math.abs(video.currentTime - want) > 0.1) video.currentTime = want; return; }
        if (video.paused) { video.play().catch(() => {}); return; }
        playing = video.readyState >= 3 && !video.seeking; buffering = !playing; pos = video.currentTime;
      }
    } catch (e) { return; }
    if (buffering || !playing) return;
    const drift = pos - want; // positivo = celular adiantado
    const now = performance.now();
    // aprende quanto o pulo atrasa, para pular já um pouco à frente da próxima vez
    if (checkAfterSeek && now - checkAfterSeek > 1500) {
      const k = isYT ? 'yt' : 'video';
      seekLead[k] = Math.max(0, Math.min(3, seekLead[k] - drift * 0.7));
      checkAfterSeek = null;
    }
    if (Math.abs(drift) > (isYT ? 1.5 : 0.7) && now - lastSeek > (isYT ? 3000 : 1500)) {
      setRate(1);
      const to = Math.max(0, want + seekLead[isYT ? 'yt' : 'video']);
      if (isYT) yt.seekTo(to, true); else video.currentTime = to;
      lastSeek = now; checkAfterSeek = now;
      return;
    }
    if (isYT) {
      // YouTube só aceita velocidades fixas
      if (Math.abs(drift) < 0.12) setRate(1);
      else if (Math.abs(drift) > 0.25) setRate(drift > 0 ? 0.75 : 1.25);
    } else {
      const r = Math.abs(drift) < 0.05 ? 1 : Math.max(0.75, Math.min(1.25, 1 - drift * 0.9));
      setRate(Math.round(r * 100) / 100);
    }
  }, 250);

  // ajuste manual
  function showOffset() {
    $('#lyOffset').textContent = offset === 0 ? 'Sincronia automática' : `Ajuste: ${offset > 0 ? '+' : ''}${offset.toFixed(2).replace('.', ',')}s`;
  }
  function nudge(d) {
    offset = Math.round((offset + d) * 100) / 100;
    offset = Math.max(-5, Math.min(5, offset));
    localStorage.setItem('kk_lyr_offset', offset);
    showOffset();
  }
  $('#lyLate').onclick = () => nudge(0.25);
  $('#lyEarly').onclick = () => nudge(-0.25);
  $('#lyOffset').onclick = () => { offset = 0; localStorage.setItem('kk_lyr_offset', 0); showOffset(); };
  showOffset();
  (function cdgLoop() { if (cdgOn && active) cdg.update(target() + 0.05); requestAnimationFrame(cdgLoop); })();

  socket.on('lyrics:play', (p) => {
    base = { t: p.t, at: Date.now() - (rtt / 2) * 1000, paused: p.paused };
    const changed = !cur || cur.uid !== p.uid;
    cur = { uid: p.uid, item: p.item };
    if (changed) start();
  });
  socket.on('lyrics:pos', (p) => {
    if (!cur || p.uid !== cur.uid) return;
    const wasPaused = base.paused;
    base = { t: p.t, at: Date.now() - (rtt / 2) * 1000, paused: p.paused };
    if (p.paused && !wasPaused) {
      try { if (cur.item.source === 'yt') { if (ytReady) yt.pauseVideo(); } else video.pause(); } catch (e) { /* ok */ }
    }
  });
  socket.on('connect', () => { if (active) socket.emit('lyrics:join'); });

  // ---------- Botões ----------
  function toggleMute() {
    muted = !muted;
    if (ytReady) muted ? yt.mute() : (yt.unMute(), yt.setVolume(100));
    video.muted = muted;
    if (!muted && video.src) video.play().catch(() => {});
    updateMuteBtn();
  }
  $('#lyMute').onclick = toggleMute;
  $('#lyMute2').onclick = toggleMute;
  $('#lyFull').onclick = () => {
    $('#lyBox').classList.add('full');
    const el = $('#lyBox');
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ok */ }
  };
  $('#lyExit').onclick = () => {
    $('#lyBox').classList.remove('full');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) $('#lyBox').classList.remove('full'); });
  updateMuteBtn();

  return {
    setActive(on) {
      if (on === active) return;
      active = on;
      if (on) { ping(); socket.emit('lyrics:join'); if (cur) start(); }
      else {
        socket.emit('lyrics:leave');
        // para de baixar vídeo quando a aba está fechada
        try { if (ytReady) yt.stopVideo(); } catch (e) { /* ok */ }
        video.pause(); video.removeAttribute('src'); video.load(); cdgOn = false;
        cur = null;
      }
    },
    onState(s) {
      if (!active) return;
      if (s.phase === 'standby' && s.current) {
        const left = s.phaseEndsAt ? Math.max(0, Math.round((s.phaseEndsAt - s.serverNow) / 1000)) : '';
        if (cur) stop();
        $('#lyTitle').textContent = s.current.item.title;
        $('#lySinger').textContent = '🎤 ' + (s.current.item.singer || 'Convidado');
        msg(`Prepare-se! Começa em instantes${left ? ` (${left}s)` : ''}…`);
      } else if (s.phase !== 'playing' && cur) stop(s.phase === 'result' ? 'Fim da música! Veja a nota no telão ⭐' : undefined);
      else if (s.phase === 'playing' && !cur) socket.emit('lyrics:join');
    },
  };
})();
