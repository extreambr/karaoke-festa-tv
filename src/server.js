// Servidor local: serve as telas (operador, público, celular) e sincroniza tudo via socket.io
const express = require('express');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Store } = require('./store');
const { Library, ACCEPT, acceptList } = require('./library');
const yt = require('./youtube');

const SUGGESTIONS = ['Evidências - Chitãozinho & Xororó', 'Garçom - Reginaldo Rossi', 'Exagerado - Cazuza', 'Tempo Perdido - Legião Urbana', 'Anunciação - Alceu Valença', 'Sozinho - Caetano Veloso', 'Cheia de Manias - Raça Negra', 'Fogo e Paixão - Wando', 'Infiel - Marília Mendonça', 'Medo Bobo - Maiara & Maraisa', 'Deixa Acontecer - Grupo Revelação', 'Trem-Bala - Ana Vilela', 'Velha Infância - Tribalistas', 'Ainda Bem - Marisa Monte', 'Cuida Bem Dela - Henrique & Juliano', 'Pais e Filhos - Legião Urbana', 'Atrasadinha - Felipe Araújo', 'Meu Erro - Paralamas do Sucesso', 'Eduardo e Mônica - Legião Urbana', 'Faroeste Caboclo - Legião Urbana', 'Será - Legião Urbana', 'Primeiros Erros - Capital Inicial', 'Natasha - Capital Inicial', 'Tédio - Biquini Cavadão', 'Lanterna dos Afogados - Paralamas do Sucesso', 'Óculos - Paralamas do Sucesso', 'Pro Dia Nascer Feliz - Barão Vermelho', 'Bete Balanço - Barão Vermelho', 'Sonífera Ilha - Titãs', 'Epitáfio - Titãs', 'Pra Você Guardei o Amor - Nando Reis', 'All Star - Nando Reis', 'Por Onde Andei - Nando Reis', 'Do Seu Lado - Jota Quest', 'Fácil - Jota Quest', 'Na Sua Estante - Pitty', 'Me Adora - Pitty', 'Anna Júlia - Los Hermanos', 'Proibida Pra Mim - Charlie Brown Jr.', 'Só os Loucos Sabem - Charlie Brown Jr.', 'Ela Vai Voltar - Charlie Brown Jr.', 'Mulher de Fases - Raimundos', 'Pelados em Santos - Mamonas Assassinas', 'Vira-Vira - Mamonas Assassinas', 'Amor I Love You - Marisa Monte', 'Já Sei Namorar - Tribalistas', 'Malandragem - Cássia Eller', 'O Segundo Sol - Cássia Eller', 'Codinome Beija-Flor - Cazuza', 'O Tempo Não Para - Cazuza', 'Fullgás - Marina Lima', 'Como Uma Onda - Lulu Santos', 'Tempos Modernos - Lulu Santos', 'Assim Caminha a Humanidade - Lulu Santos', 'Lindo Balão Azul - Guilherme Arantes', 'Meu Mundo e Nada Mais - Guilherme Arantes', 'Detalhes - Roberto Carlos', 'Como É Grande o Meu Amor Por Você - Roberto Carlos', 'Emoções - Roberto Carlos', 'Sereia - Lulu Santos', 'Andança - Beth Carvalho', 'O Show Tem Que Continuar - Fundo de Quintal', 'Tá Escrito - Grupo Revelação', 'Coração Radiante - Grupo Revelação', 'Sorriso Maroto - Assim Você Mata o Papai', 'Ligando os Fatos - Sorriso Maroto', 'Cilada - Molejo', 'Que Se Chama Amor - Só Pra Contrariar', 'Mineirinho - Só Pra Contrariar', 'Essa Tal Liberdade - Só Pra Contrariar', 'Domingo - Exaltasamba', 'Me Apaixonei Pela Pessoa Errada - Exaltasamba', 'Livre Pra Voar - Exaltasamba', 'Pagode Russo - Luiz Gonzaga', 'Asa Branca - Luiz Gonzaga', 'Xote dos Milagres - Falamansa', 'Cobertor de Orelha - Falamansa', 'Chorando Se Foi - Kaoma', 'Tic Tic Nervoso - Magazine', 'Festa no Apê - Latino', 'Dança da Manivela - Asa de Águia', 'Eva - Banda Eva', 'Arerê - Ivete Sangalo', 'Sorte Grande - Ivete Sangalo', 'Festa - Ivete Sangalo', 'O Canto da Cidade - Daniela Mercury', 'Rapunzel - Daniela Mercury', 'Mal Acostumado - Araketu', 'Dormi na Praça - Bruno & Marrone', 'Choram as Rosas - Bruno & Marrone', 'Amor de Primavera - Bruno & Marrone', 'É o Amor - Zezé Di Camargo & Luciano', 'No Dia em Que Eu Saí de Casa - Zezé Di Camargo & Luciano', 'Pense em Mim - Leandro & Leonardo', 'Entre Tapas e Beijos - Leandro & Leonardo', 'Esperando na Janela - Leonardo', 'Página de Amigos - Chitãozinho & Xororó', 'Fio de Cabelo - Chitãozinho & Xororó', 'Saudade de Minha Terra - Belmonte & Amaraí', 'Ai Se Eu Te Pego - Michel Teló', 'Camaro Amarelo - Munhoz & Mariano', 'Sufoco - Matheus & Kauan', 'Liberdade Provisória - Henrique & Juliano', 'Vidro Fumê - Bruno & Marrone', 'Seu Astral - Jorge & Mateus', 'Propaganda - Jorge & Mateus', 'Amo Noite e Dia - Jorge & Mateus', 'Eu Sei de Cor - Marília Mendonça', 'Supera - Marília Mendonça', 'Todo Mundo Vai Sofrer - Marília Mendonça', 'Graveto - Marília Mendonça', 'Ciumeira - Marília Mendonça', 'Não Pare - Matheus & Kauan', 'Pode Chorar - Jorge & Mateus', 'Bebi Liguei - Marília Mendonça', 'Romance Ideal - Paralamas do Sucesso', 'Garota de Ipanema - Tom Jobim', 'Águas de Março - Elis Regina', 'Como Nossos Pais - Elis Regina', 'O Bêbado e a Equilibrista - Elis Regina', 'Aquarela - Toquinho', 'País Tropical - Jorge Ben Jor', 'Mas Que Nada - Jorge Ben Jor', 'Taj Mahal - Jorge Ben Jor', 'Sina - Djavan', 'Oceano - Djavan', 'Flor de Lis - Djavan', 'Lilás - Djavan', 'Você Não Me Ensinou a Te Esquecer - Caetano Veloso', 'Leãozinho - Caetano Veloso', 'Trem das Onze - Adoniran Barbosa', 'Mulheres - Martinho da Vila', "Ai Que Saudade D'Ocê - Geraldo Azevedo", 'Morena Tropicana - Alceu Valença', 'Fico Assim Sem Você - Adriana Calcanhotto', 'Mais Uma Vez - Renato Russo', 'Bohemian Rhapsody - Queen', "Don't Stop Me Now - Queen", 'We Are the Champions - Queen', 'I Will Survive - Gloria Gaynor', "Livin' on a Prayer - Bon Jovi", "It's My Life - Bon Jovi", 'Dancing Queen - ABBA', 'Mamma Mia - ABBA', "Sweet Child O' Mine - Guns N' Roses", "November Rain - Guns N' Roses", 'Total Eclipse of the Heart - Bonnie Tyler', 'I Want It That Way - Backstreet Boys', 'Wannabe - Spice Girls', 'Hotel California - Eagles', "Don't Stop Believin' - Journey", 'Billie Jean - Michael Jackson', 'Thriller - Michael Jackson', 'Girls Just Want to Have Fun - Cyndi Lauper', 'Like a Prayer - Madonna', 'I Wanna Dance with Somebody - Whitney Houston', 'I Will Always Love You - Whitney Houston', 'My Heart Will Go On - Celine Dion', 'Hey Jude - The Beatles', 'Let It Be - The Beatles', 'Wonderwall - Oasis', 'Zombie - The Cranberries', 'Creep - Radiohead', 'Smells Like Teen Spirit - Nirvana', 'Shallow - Lady Gaga & Bradley Cooper', 'Rolling in the Deep - Adele', 'Someone Like You - Adele', 'Shape of You - Ed Sheeran', 'Perfect - Ed Sheeran', 'Uptown Funk - Bruno Mars', 'Just the Way You Are - Bruno Mars', 'Despacito - Luis Fonsi', 'La Bamba - Ritchie Valens', 'Bésame Mucho - Luis Miguel', "Livin' la Vida Loca - Ricky Martin", "Hips Don't Lie - Shakira", 'Wake Me Up Before You Go-Go - Wham!', 'Careless Whisper - George Michael', 'Africa - Toto', 'Take On Me - a-ha', 'Every Breath You Take - The Police', 'Yesterday - The Beatles', 'Imagine - John Lennon', 'My Way - Frank Sinatra', 'Halo - Beyoncé', 'Happy - Pharrell Williams', 'Poker Face - Lady Gaga', 'Toxic - Britney Spears', '...Baby One More Time - Britney Spears', 'Mr. Brightside - The Killers', 'Sweet Caroline - Neil Diamond', 'Highway to Hell - AC/DC', 'Pumped Up Kicks - Foster the People', 'Flowers - Miley Cyrus', 'Anunciação (ao vivo) - Alceu Valença'];

const uid = () => crypto.randomBytes(6).toString('hex');
const now = () => Date.now();

const VIRTUAL = /virtual|vmware|vbox|virtualbox|hyper-v|vethernet|wsl|docker|loopback|bluetooth|\btap\b|tap-|\btun\b|zerotier|tailscale|hamachi|radmin|npcap|vpn|nordlynx|wireguard|openvpn|forti|cisco|anyconnect|pangp|utun|bridge100|llw|awdl/i;
let EXTRA_IPS = [];
function lanIPs() {
  const out = [];
  let ifaces = {};
  try { ifaces = os.networkInterfaces(); } catch (e) { /* Android pode negar acesso */ }
  for (const x of EXTRA_IPS) if (x && !Object.values(ifaces).flat().some(a => a && a.address === x)) out.push({ name: 'Wi-Fi', address: x, virtual: false });
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, virtual: VIRTUAL.test(name) });
    }
  }
  // Prioriza o adaptador real (Wi-Fi/Ethernet) e redes domésticas comuns
  const score = (x) => (x.virtual ? 0 : 100) + (/wi-?fi|wlan|wireless|ethernet|^eth|^en\d|conexão local|local area/i.test(x.name) ? 20 : 0)
    + (x.address.startsWith('192.168.') ? 3 : x.address.startsWith('10.') ? 2 : x.address.startsWith('172.') ? 1 : 0);
  out.sort((a, b) => score(b) - score(a));
  return out;
}

function songKey(item) { return item.source === 'yt' ? 'yt:' + item.videoId : 'local:' + item.localId; }

async function startServer({ dataDir, port = 3456, onSettings = () => {}, onScreenCommand = () => {}, platform = 'desktop', extraIPs = [] }) {
  EXTRA_IPS = extraIPs.filter(Boolean);
  const firstRun = !fs.existsSync(path.join(dataDir, 'karaoke-data.json'));
  const store = new Store(dataDir);
  // Na TV não há microfone: nota pela plateia
  if (firstRun && platform === 'tv') { store.data.settings.scoring.mode = 'reactions'; store.data.settings.audienceVote = true; store.save(); }
  // Recados passam a ir direto para o telão por padrão (ajuste aplicado uma vez em quem já usava)
  if (!store.data.settings._msgAutoV1) { store.data.settings.messagesModeration = false; store.data.settings._msgAutoV1 = true; store.save(); }
  // PIN para o organizador controlar pelo celular (página /admin)
  const adminPin = String(Math.floor(1000 + Math.random() * 9000));
  const loginTries = new Map();
  const D = store.data;
  const photosDir = path.join(dataDir, 'photos');
  const assetsDir = path.join(dataDir, 'assets');
  fs.mkdirSync(photosDir, { recursive: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  const token = uid() + uid();
  const importDir = path.join(dataDir, 'Acervo importado');
  fs.mkdirSync(importDir, { recursive: true });
  const library = new Library(path.join(dataDir, 'cache'));
  const scanAll = () => library.scan([importDir, ...D.settings.localFolders]);
  library.onChange = () => broadcast();
  scanAll();

  // ---------- Estado da sessão ----------
  const S = {
    queue: [],
    current: null, // {item, uid, startedAt, pausedAt, reactions, reactionCounts, pitch, ended}
    phase: 'idle', // idle | standby | playing | result | podium
    phaseEndsAt: null,
    paused: false,
    lastResult: null,
    party: null,
    micLevel: 0,
  };
  let phaseTimer = null;

  function newParty(name) {
    if (S.party) { S.party.endedAt = now(); }
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    S.party = { id: uid(), name: name || `Festa de ${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`, startedAt: now(), endedAt: null, clients: [] };
    D.parties.push(S.party);
    store.save();
  }
  newParty();

  // ---------- HTTP ----------
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 15e6 });
  const pub = path.join(__dirname, '..', 'public');

  app.use(express.static(pub, { index: false }));
  app.get('/', (req, res) => res.sendFile(path.join(pub, 'guest.html')));
  app.get('/operator', (req, res) => res.sendFile(path.join(pub, 'operator.html')));
  app.get('/screen', (req, res) => res.sendFile(path.join(pub, 'screen.html')));
  app.get('/admin', (req, res) => res.sendFile(path.join(pub, 'admin.html')));
  app.post('/api/login', express.json({ limit: '1kb' }), (req, res) => {
    const ip = req.ip || 'x'; const t = loginTries.get(ip) || { n: 0, until: 0 };
    if (Date.now() < t.until) return res.status(429).json({ error: 'Muitas tentativas. Espere 1 minuto.' });
    if (String(req.body && req.body.pin || '') === adminPin) { loginTries.delete(ip); return res.json({ token }); }
    t.n++; if (t.n >= 5) { t.n = 0; t.until = Date.now() + 60000; } loginTries.set(ip, t);
    res.status(401).json({ error: 'PIN incorreto.' });
  });
  app.use('/photos', express.static(photosDir));
  app.use('/assets', express.static(assetsDir));

  app.get('/media/:id', (req, res) => {
    const it = library.get(req.params.id);
    if (!it) return res.status(404).end();
    res.sendFile(it.file, { dotfiles: 'allow' });
  });
  app.get('/cdg/:id', (req, res) => {
    const it = library.get(req.params.id);
    if (!it || !it.cdg) return res.status(404).end();
    res.sendFile(it.cdg, { dotfiles: 'allow' });
  });

  // Importação de arquivos (enviados pela tela de operação, um por vez, em streaming)
  let rescanT = null;
  app.post('/api/import', (req, res) => {
    if (req.query.token !== token) return res.status(403).end();
    const raw = path.basename(String(req.query.name || 'arquivo')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180);
    const ext = path.extname(raw).toLowerCase();
    if (!acceptList().includes(ext)) { req.resume(); return res.status(415).json({ error: `Formato ${ext || 'desconhecido'} não suportado` }); }
    const sub = String(req.query.folder || '').replace(/[<>:"|?*\x00-\x1f]/g, '_').split(/[\\/]/).filter(x => x && x !== '..' && x !== '.').slice(0, 4);
    const dir = path.join(importDir, ...sub);
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, raw);
    const tmp = dest + '.enviando';
    const out = fs.createWriteStream(tmp);
    req.pipe(out);
    out.on('finish', () => {
      fs.renameSync(tmp, dest);
      clearTimeout(rescanT); rescanT = setTimeout(scanAll, 1500);
      res.json({ ok: true });
    });
    out.on('error', (e) => { try { fs.unlinkSync(tmp); } catch (x) { /* nada */ } res.status(500).json({ error: e.message }); });
    req.on('aborted', () => { out.destroy(); try { fs.unlinkSync(tmp); } catch (x) { /* nada */ } });
  });

  app.get('/qr.svg', async (req, res) => {
    const svg = await QRCode.toString(guestUrl(), { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  });

  app.get('/photos-zip-list', (req, res) => res.json(D.photos.filter(p => !req.query.party || p.partyId === req.query.party)));

  app.post('/api/upload', express.raw({ type: '*/*', limit: '15mb' }), (req, res) => {
    if (req.query.token !== token) return res.status(403).end();
    const kind = req.query.kind === 'background' ? 'background' : 'logo';
    const ext = (req.query.ext || 'png').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'png';
    const name = `${kind}-${now()}.${ext}`;
    fs.writeFileSync(path.join(assetsDir, name), req.body);
    D.settings[kind] = '/assets/' + name;
    store.save();
    broadcast();
    res.json({ url: D.settings[kind] });
  });

  function guestUrl() {
    const list = lanIPs();
    const ip = list.find(x => x.address === D.settings.guestHost) || list[0];
    return `http://${ip ? ip.address : 'localhost'}:${actualPort}/`;
  }

  // ---------- Estado público ----------
  function guestsOnline() { return io.sockets.adapter.rooms.get('guests')?.size || 0; }

  function publicState() {
    return {
      settings: {
        eventName: D.settings.eventName, logo: D.settings.logo, background: D.settings.background,
        colors: D.settings.colors, frameColor: D.settings.frameColor, scoring: D.settings.scoring,
        showQR: D.settings.showQR, suggestions: D.settings.suggestions, maxPerGuest: D.settings.maxPerGuest,
        photoEnabled: D.settings.photo.enabled, volume: D.settings.volume, lyricsOnPhone: D.settings.lyricsOnPhone,
        platform, tvVideoQuality: D.settings.tvVideoQuality,
        audienceVote: D.settings.audienceVote, messagesEnabled: D.settings.messagesEnabled, messagesModeration: D.settings.messagesModeration,
      },
      queue: S.queue,
      current: S.current ? { item: S.current.item, uid: S.current.uid, startedAt: S.current.startedAt, pitch: S.current.pitch, reactions: S.current.reactions } : null,
      phase: S.phase, phaseEndsAt: S.phaseEndsAt, paused: S.paused, serverNow: now(),
      lastResult: S.lastResult,
      guestUrl: guestUrl(),
      guestsOnline: guestsOnline(),
      tournament: D.tournament,
      photoCount: D.photos.length,
      voting: S.phase === 'voting' && S.voting ? { uid: S.voting.uid, count: Object.keys(S.voting.votes).length, excluded: S.voting.excluded } : null,
      rankingShow: S.phase === 'ranking' ? S.rankingShow : null,
      suggestions: suggestionsCached(),
    };
  }

  function operatorState() {
    return {
      ...publicState(),
      fullSettings: D.settings,
      playlists: D.playlists,
      party: S.party,
      ips: lanIPs(),
      libraryCount: library.items.size,
      libraryScanning: library.scanning,
      library: library.summary(),
      messagesPending: MSG.pending,
      messagesShown: MSG.shown.slice(0, 15),
      importDir,
      acceptExt: acceptList(),
      adminPin, platform,
    };
  }

  let bTimer = null;
  function broadcast() {
    clearTimeout(bTimer);
    bTimer = setTimeout(() => {
      const ps = publicState();
      io.to('guests').emit('state', ps);
      io.to('screens').emit('state', ps);
      io.to('operators').emit('state', operatorState());
    }, 30);
  }

  // ---------- Sugestões e estatísticas ----------
  function ranking(list, limit = 20) {
    const m = new Map();
    for (const h of list) {
      if (h.skipped || h.auto) continue;
      const k = h.key;
      const e = m.get(k) || { key: k, item: h.item, title: h.item.title, count: 0, best: 0 };
      e.count++; e.best = Math.max(e.best, h.score || 0); e.item = h.item;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.count - a.count || b.best - a.best).slice(0, limit);
  }

  // Sugestões: mais cantadas + músicas do acervo + lista de clássicos, sem repetir as já mostradas
  function makeSuggestions(exclude = [], count = 12) {
    if (!D.settings.suggestions) return [];
    const ex = new Set(exclude.map(x => String(x).toLowerCase()));
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const out = [];
    const take = (list, n) => { for (const x of list) { if (out.length >= count || n <= 0) break; const k = x.title.toLowerCase(); if (ex.has(k) || out.some(o => o.title.toLowerCase() === k)) continue; out.push(x); n--; } };
    const top = shuffle(ranking(D.history, 30)).map(r => ({ title: r.title, item: r.item, popular: true }));
    const lib = shuffle([...library.items.values()].slice(0, 5000)).slice(0, 60).map(it => ({ title: it.title, item: { source: 'local', localId: it.id, title: it.title, kind: it.kind }, local: true }));
    take(top, 4);
    take(lib, 4);
    take(shuffle(SUGGESTIONS.map(t => ({ title: t, query: t }))), count);
    // se acabou tudo o que não foi mostrado, recomeça
    if (out.length < Math.min(6, count) && exclude.length) return makeSuggestions([], count);
    return shuffle(out);
  }
  function suggestionList() { return makeSuggestions([], 12); }

  // Sugestões mudam a cada 2 min
  let cachedSugg = null, suggAt = 0;
  const _sugg = suggestionList;
  function suggestionsCached() { if (!cachedSugg || now() - suggAt > 120000) { cachedSugg = _sugg(); suggAt = now(); } return cachedSugg; }

  function stats(partyId) {
    const hist = D.history.filter(h => !h.skipped && !h.auto);
    const byHour = Array(24).fill(0), byWeekday = Array(7).fill(0);
    for (const h of hist) { const d = new Date(h.at); byHour[d.getHours()]++; byWeekday[d.getDay()]++; }
    const parties = D.parties.map(p => {
      const ph = hist.filter(h => h.partyId === p.id);
      const hours = Array(24).fill(0);
      for (const h of ph) hours[new Date(h.at).getHours()]++;
      const peak = ph.length ? hours.indexOf(Math.max(...hours)) : null;
      const champ = ranking(ph, 1)[0] || null;
      const scored = ph.filter(h => typeof h.score === 'number');
      const best = scored.sort((a, b) => b.score - a.score)[0] || null;
      const singers = new Map();
      for (const h of ph) if (h.singer) singers.set(h.singer, (singers.get(h.singer) || 0) + 1);
      const topSinger = [...singers.entries()].sort((a, b) => b[1] - a[1])[0] || null;
      return {
        id: p.id, name: p.name, startedAt: p.startedAt, endedAt: p.endedAt,
        songs: ph.length, phones: (p.clients || []).length, peakHour: peak, hours,
        champion: champ ? { title: champ.title, count: champ.count } : null,
        best: best ? { title: best.item.title, singer: best.singer, score: best.score } : null,
        topSinger: topSinger ? { name: topSinger[0], count: topSinger[1] } : null,
        avgScore: scored.length ? Math.round(scored.reduce((s, h) => s + h.score, 0) / scored.length) : null,
        photos: D.photos.filter(f => f.partyId === p.id).length,
        singers: p.id === S.party.id ? singerStats(ph) : undefined,
      };
    }).reverse();
    return { total: hist.length, byHour, byWeekday, ranking: ranking(hist, 30), parties, currentPartyId: S.party.id, singersAll: singerStats(hist) };
  }

  // ---------- Fila e reprodução ----------
  function clearPhase() { clearTimeout(phaseTimer); phaseTimer = null; S.phaseEndsAt = null; }

  function pickAutoplay() {
    if (!D.settings.autoplay) return null;
    let pool = [];
    const pl = D.playlists.find(p => p.id === D.settings.autoplayPlaylistId);
    if (pl && pl.items.length) pool = pl.items;
    else pool = ranking(D.history, 30).map(r => r.item);
    if (!pool.length) return null;
    const recent = new Set(D.history.slice(-5).map(h => h.key));
    const fresh = pool.filter(i => !recent.has(songKey(i)));
    const choice = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    return { ...choice, id: uid(), singer: '', auto: true, addedAt: now() };
  }

  function playNext() {
    clearPhase();
    S.paused = false;
    let item = S.queue.shift();
    if (!item) item = pickAutoplay();
    if (!item) {
      S.current = null; S.phase = 'idle';
      broadcast();
      return;
    }
    S.current = { item, uid: uid(), startedAt: null, reactions: 0, reactionCounts: {}, pitch: 0, ended: false };
    const wait = item.auto ? 0 : Number(D.settings.standbySeconds) || 0;
    if (wait > 0) {
      S.phase = 'standby';
      S.phaseEndsAt = now() + wait * 1000;
      phaseTimer = setTimeout(startPlaying, wait * 1000);
    } else startPlaying();
    broadcast();
  }

  function startPlaying() {
    clearPhase();
    if (!S.current) return;
    S.phase = 'playing';
    S.current.startedAt = now();
    S.paused = false;
    io.to('screens').emit('play', { item: S.current.item, uid: S.current.uid, pitch: 0 });
    S.current.pos = { t: 0, paused: false, at: now() };
    sendLyrics(io.to('lyrics'));
    broadcast();
  }

  // Letra no celular: manda o que está tocando e a posição atual
  function lyricsPayload() {
    if (!D.settings.lyricsOnPhone || S.phase !== 'playing' || !S.current) return null;
    const c = S.current, p = c.pos || { t: 0, paused: false, at: c.startedAt || now() };
    const t = p.paused ? p.t : p.t + (now() - p.at) / 1000;
    const it = c.item;
    return { uid: c.uid, t, paused: p.paused, item: { source: it.source, videoId: it.videoId, localId: it.localId, kind: it.kind, title: it.title, singer: it.singer, auto: !!it.auto } };
  }
  function sendLyrics(target) { const p = lyricsPayload(); if (p) target.emit('lyrics:play', p); }

  function computeScore(metrics) {
    const sc = D.settings.scoring;
    const diff = Number(sc.difficulty) || 2;
    const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
    const crowd = Math.max(3, guestsOnline() * (diff === 1 ? 2 : diff === 2 ? 4 : 7));
    const reactScore = Math.min(1, (S.current.reactions || 0) / crowd);
    if (sc.mode === 'off') return null;
    if (sc.mode === 'random') {
      const lo = diff === 1 ? 75 : diff === 2 ? 60 : 40;
      return clamp(lo + Math.random() * (100 - lo));
    }
    if (sc.mode === 'reactions') {
      const base = diff === 1 ? 60 : diff === 2 ? 45 : 25;
      return clamp(base + (100 - base) * reactScore);
    }
    // volume: proporção do tempo em que havia voz no microfone + bônus da plateia
    const ratio = metrics && metrics.frames > 0 ? metrics.voiced / metrics.frames : 0;
    const target = diff === 1 ? 0.35 : diff === 2 ? 0.5 : 0.7; // fração de tempo cantando para nota máxima
    const base = diff === 1 ? 55 : diff === 2 ? 40 : 20;
    const v = Math.min(1, ratio / target);
    return clamp(base + (100 - base) * (0.85 * v + 0.15 * reactScore));
  }

  const singerNames = (item) => [item.singer, item.duet].map(x => String(x || '').trim()).filter(Boolean);
  const singerLabel = (item) => singerNames(item).join(' & ');

  function pushHistory(c, score, { skipped = false, vote = null } = {}) {
    const item = c.item;
    const entry = {
      id: uid(), key: songKey(item), item: { source: item.source, videoId: item.videoId, localId: item.localId, title: item.title, thumb: item.thumb, duration: item.duration, kind: item.kind },
      singer: item.singer || '', duet: item.duet || '', clientId: item.clientId || null, score, vote, reactions: c.reactions, at: now(), partyId: S.party.id, skipped, auto: !!item.auto,
    };
    if (c.startedAt || skipped) D.history.push(entry);
    return entry;
  }

  function finishSong(metrics, { skipped = false } = {}) {
    if (!S.current || S.current.ended) return;
    S.current.ended = true;
    clearPhase();
    const c = S.current, item = c.item;
    if (skipped || item.auto) {
      pushHistory(c, null, { skipped });
      store.save();
      S.lastResult = null;
      playNext();
      return;
    }
    const base = computeScore(metrics); // null se a pontuação estiver desligada
    if (D.settings.audienceVote && guestsOnline() > 0) {
      // votação da plateia antes da nota
      S.voting = { uid: c.uid, base, votes: {}, excluded: item.clientId || null };
      S.phase = 'voting';
      const secs = Math.max(5, Number(D.settings.voteSeconds) || 12);
      S.phaseEndsAt = now() + secs * 1000;
      phaseTimer = setTimeout(finalizeVote, secs * 1000);
      broadcast();
      return;
    }
    publishResult(c, base, null);
  }

  function finalizeVote() {
    const v = S.voting; S.voting = null;
    clearPhase();
    if (!v || !S.current) { playNext(); return; }
    const stars = Object.values(v.votes);
    const avg = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;
    let score = v.base;
    if (avg !== null) {
      const w = Math.max(0, Math.min(100, Number(D.settings.voteWeight ?? 50))) / 100;
      const vs = avg * 20;
      score = score === null ? Math.round(vs) : Math.round(score * (1 - w) + vs * w);
    }
    publishResult(S.current, score, avg !== null ? { avg: Math.round(avg * 10) / 10, count: stars.length } : null);
  }

  function publishResult(c, score, vote) {
    const item = c.item;
    const entry = pushHistory(c, score, { vote });
    // Torneio: no dueto, a nota vale para os dois
    const T = D.tournament;
    if (T && T.active && !T.finished && score !== null) {
      for (const n of singerNames(item)) {
        const p = T.participants.find(p => p.name.trim().toLowerCase() === n.toLowerCase());
        if (p) p.scores.push({ score, title: item.title, at: now(), duet: !!item.duet });
      }
    }
    store.save();
    if (score === null) { S.lastResult = null; playNext(); return; }
    S.lastResult = { historyId: entry.id, singer: singerLabel(item), title: item.title, score, vote, reactions: c.reactions, photo: null, clientId: item.clientId || null };
    S.phase = 'result';
    const secs = Math.max(Number(D.settings.resultSeconds) || 12, D.settings.photo.enabled ? 11 : 3);
    S.phaseEndsAt = now() + secs * 1000;
    io.to('screens').emit('result', { ...S.lastResult, takePhoto: D.settings.photo.enabled });
    phaseTimer = setTimeout(playNext, secs * 1000);
    broadcast();
  }

  function savePhoto(historyId, dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) return null;
    const h = D.history.find(x => x.id === historyId);
    const id = uid();
    const file = `${new Date().toISOString().slice(0, 10)}_${id}.jpg`;
    fs.writeFileSync(path.join(photosDir, file), Buffer.from(dataUrl.split(',')[1], 'base64'));
    // uma foto por apresentação: a nova substitui a anterior
    const old = D.photos.find(p => p.historyId && p.historyId === historyId);
    if (old) { try { fs.unlinkSync(path.join(photosDir, old.file)); } catch (e) { /* ok */ } D.photos = D.photos.filter(p => p !== old); }
    const ph = { id, file, url: '/photos/' + file, historyId, singer: h ? [h.singer, h.duet].filter(Boolean).join(' & ') : '', title: h?.item.title || '', score: h?.score ?? null, at: now(), partyId: S.party.id };
    D.photos.push(ph);
    if (S.lastResult && S.lastResult.historyId === historyId) S.lastResult.photo = ph.url;
    store.save();
    broadcast();
    return ph;
  }

  function showRanking() {
    if (S.phase === 'playing' || S.phase === 'voting') return false; // não interrompe quem está cantando
    S.rankingShow = singerStats(D.history.filter(h => h.partyId === S.party.id));
    clearPhase();
    S.phase = 'ranking'; S.phaseEndsAt = now() + 20000;
    phaseTimer = setTimeout(playNext, 20000);
    broadcast();
    return true;
  }

  // ---------- Recados ----------
  const MSG = { pending: [], shown: [], last: new Map() };
  function approveMsg(m) {
    MSG.shown.unshift({ ...m, approvedAt: now() }); MSG.shown = MSG.shown.slice(0, 50);
    io.to('screens').emit('message', { name: m.name, text: m.text });
    io.to('guests').emit('msg:status', { clientId: m.clientId, id: m.id, status: 'approved' });
  }

  // ---------- Ranking de cantores ----------
  function singerStats(list) {
    const m = new Map();
    for (const h of list) {
      if (h.skipped || h.auto) continue;
      for (const n of [h.singer, h.duet].map(x => String(x || '').trim()).filter(Boolean)) {
        const k = n.toLowerCase();
        const e = m.get(k) || { name: n, songs: 0, duets: 0, best: null, bestTitle: '', sum: 0, scored: 0, reactions: 0 };
        e.songs++; if (h.duet) e.duets++;
        e.reactions += h.reactions || 0;
        if (typeof h.score === 'number') { e.sum += h.score; e.scored++; if (e.best === null || h.score > e.best) { e.best = h.score; e.bestTitle = h.item.title; } }
        m.set(k, e);
      }
    }
    const arr = [...m.values()].map(e => ({ ...e, avg: e.scored ? Math.round(e.sum / e.scored) : null }));
    arr.sort((a, b) => (b.best ?? -1) - (a.best ?? -1) || b.songs - a.songs);
    const top = (f, filter = () => true) => { const c = arr.filter(filter).sort(f)[0]; return c || null; };
    const medals = arr.length ? {
      bestScore: top((a, b) => (b.best ?? -1) - (a.best ?? -1), e => e.best !== null),
      mostSongs: top((a, b) => b.songs - a.songs),
      mostReactions: top((a, b) => b.reactions - a.reactions, e => e.reactions > 0),
      bestAvg: top((a, b) => (b.avg ?? -1) - (a.avg ?? -1), e => e.scored >= 2),
    } : {};
    return { singers: arr, medals };
  }

  function addToQueue(item, { singer, duet = '', clientId, top = false } = {}) {
    const clean = {
      id: uid(), source: item.source === 'local' ? 'local' : 'yt',
      videoId: item.source === 'local' ? undefined : String(item.videoId || '').replace(/[^\w-]/g, '').slice(0, 15),
      localId: item.source === 'local' ? String(item.localId || '') : undefined,
      title: String(item.title || 'Sem título').slice(0, 150),
      thumb: item.source === 'local' ? '' : String(item.thumb || '').slice(0, 300),
      duration: String(item.duration || '').slice(0, 10),
      audioOnly: !!item.audioOnly,
      kind: item.source === 'local' ? (library.get(String(item.localId || ''))?.kind || 'video') : 'yt',
      singer: String(singer || '').slice(0, 40), duet: String(duet || '').trim().slice(0, 40), clientId: clientId || null, addedAt: now(),
    };
    if (clean.source === 'yt' && !clean.videoId) return null;
    if (clean.source === 'yt' && Array.isArray(item.alts)) {
      clean.alts = item.alts.map(a => ({ videoId: String(a && a.videoId || '').replace(/[^\w-]/g, '').slice(0, 15), title: String(a && a.title || '').slice(0, 150), thumb: String(a && a.thumb || '').slice(0, 300), duration: String(a && a.duration || '').slice(0, 10) }))
        .filter(a => a.videoId && a.videoId !== clean.videoId).slice(0, 4);
    }
    if (clean.source === 'local' && !library.get(clean.localId)) return null;
    if (top) S.queue.unshift(clean); else S.queue.push(clean);
    if (S.phase === 'idle' || (S.current && S.current.item.auto && S.phase === 'playing' && false)) playNext();
    else broadcast();
    return clean;
  }

  // ---------- Sockets ----------

  let reactBT = null;
  io.on('connection', (socket) => {
    const { role, token: t, clientId, name } = socket.handshake.auth || {};
    const isOp = (role === 'operator' || role === 'screen') && t === token;
    if (role === 'screen' && isOp) socket.join('screens');
    else if (role === 'operator' && isOp) socket.join('operators');
    else {
      socket.join('guests');
      socket.data.clientId = String(clientId || socket.id).slice(0, 40);
      socket.data.name = String(name || '').slice(0, 40);
      if (S.party && !S.party.clients.includes(socket.data.clientId)) { S.party.clients.push(socket.data.clientId); store.save(); }
    }
    socket.emit('state', role === 'operator' && isOp ? operatorState() : publicState());
    if (role === 'screen' && isOp) { socket.emit('settings', D.settings); socket.emit('admin', { pin: adminPin, url: guestUrl() + 'admin', platform }); }
    if (role === 'screen' && isOp && S.phase === 'playing' && S.current) {
      socket.emit('play', { item: S.current.item, uid: S.current.uid, pitch: S.current.pitch, resumeAt: (now() - S.current.startedAt) / 1000 });
    }
    broadcast();
    socket.on('disconnect', () => broadcast());

    // --- Comum (convidado e operador) ---
    socket.on('search', async (q, cb) => {
      if (typeof cb !== 'function') return;
      try {
        const local = library.search(q, 15);
        let ytRes = [];
        let err = null;
        try { ytRes = await yt.search(q, { apiKey: D.settings.ytApiKey, suffix: D.settings.searchSuffix }); } catch (e) { err = 'Sem conexão com o YouTube'; }
        cb({ items: [...local, ...ytRes], error: ytRes.length || local.length ? null : err });
      } catch (e) { cb({ items: [], error: e.message }); }
    });

    socket.on('suggestions:more', (exclude, cb) => {
      if (typeof cb !== 'function') return;
      cb(makeSuggestions(Array.isArray(exclude) ? exclude.slice(0, 500) : [], 12));
    });
    socket.on('stats', (cb) => typeof cb === 'function' && cb(stats()));
    socket.on('photos', (cb) => typeof cb === 'function' && cb(D.photos.slice().reverse().slice(0, 300)));

    if (!isOp) {
      socket.on('setName', (n) => { socket.data.name = String(n || '').slice(0, 40); });
      socket.on('lyrics:join', () => { socket.join('lyrics'); sendLyrics(socket); });
      socket.on('lyrics:leave', () => socket.leave('lyrics'));
      socket.on('lyrics:ping', (cb) => typeof cb === 'function' && cb());
      socket.on('add', (item, singer, a3, a4) => {
        let duet = '', cb = a3;
        if (typeof a3 !== 'function') { duet = a3 || ''; cb = a4; }
        const mine = S.queue.filter(q => q.clientId === socket.data.clientId).length;
        if (mine >= (Number(D.settings.maxPerGuest) || 99)) return cb && cb({ error: `Você já tem ${mine} música(s) na fila. Espere cantar!` });
        const r = addToQueue(item || {}, { singer: singer || socket.data.name, duet, clientId: socket.data.clientId });
        cb && cb(r ? { ok: true, position: S.queue.indexOf(r) + 1 } : { error: 'Música indisponível' });
      });
      socket.on('vote', ({ uid: u, stars } = {}) => {
        const v = S.voting;
        if (S.phase !== 'voting' || !v || v.uid !== u) return;
        if (v.excluded && v.excluded === socket.data.clientId) return; // quem cantou não vota em si mesmo
        const n = Math.round(Number(stars));
        if (!(n >= 1 && n <= 5)) return;
        v.votes[socket.data.clientId] = n;
        // todos os celulares conectados já votaram: encerra antes
        const online = new Set([...(io.sockets.adapter.rooms.get('guests') || [])].map(id => io.sockets.sockets.get(id)?.data.clientId));
        if (v.excluded) online.delete(v.excluded);
        if ([...online].every(cid => v.votes[cid])) { clearPhase(); phaseTimer = setTimeout(finalizeVote, 1200); }
        broadcast();
      });
      socket.on('msg:send', (text, cb) => {
        if (typeof cb !== 'function') cb = () => {};
        if (!D.settings.messagesEnabled) return cb({ error: 'Os recados estão desligados.' });
        text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
        if (!text) return cb({ error: 'Escreva o recado.' });
        const k = socket.data.clientId, last = MSG.last.get(k) || 0;
        if (now() - last < 10000) return cb({ error: 'Espere alguns segundos para mandar outro recado.' });
        MSG.last.set(k, now());
        const m = { id: uid(), name: socket.data.name || 'Convidado', text, clientId: k, at: now() };
        if (D.settings.messagesModeration) { MSG.pending.push(m); MSG.pending = MSG.pending.slice(-100); broadcast(); cb({ ok: true, pending: true }); }
        else { approveMsg(m); broadcast(); cb({ ok: true, pending: false }); }
      });
      socket.on('photo:guest', ({ historyId, dataUrl } = {}, cb) => {
        if (typeof cb !== 'function') cb = () => {};
        if (!D.settings.photo.enabled) return cb({ error: 'As fotos estão desligadas.' });
        const h = D.history.find(x => x.id === historyId);
        if (!h || h.clientId !== socket.data.clientId) return cb({ error: 'Só quem cantou pode mandar a foto desta música.' });
        if (now() - h.at > 30 * 60 * 1000) return cb({ error: 'O tempo para mandar a foto desta música acabou.' });
        const ph = savePhoto(historyId, dataUrl);
        if (ph) io.to('screens').emit('guestPhoto', ph);
        cb(ph ? { ok: true } : { error: 'Foto inválida.' });
      });
      socket.on('removeMine', (id) => {
        const i = S.queue.findIndex(q => q.id === id && q.clientId === socket.data.clientId);
        if (i >= 0) { S.queue.splice(i, 1); broadcast(); }
      });
      socket.on('react', (emoji) => {
        if (S.phase !== 'playing' || !S.current) return;
        const allowed = ['👏', '🔥', '❤️', '😂', '🎉', '⭐', '😍', '🤘'];
        if (!allowed.includes(emoji)) return;
        S.current.reactions++;
        S.current.reactionCounts[emoji] = (S.current.reactionCounts[emoji] || 0) + 1;
        io.to('screens').emit('react', { emoji, name: socket.data.name });
        io.to('operators').emit('react', { emoji, name: socket.data.name });
        // contador de reações atualiza no máximo 2x por segundo, mesmo com muita gente reagindo
        if (!reactBT) reactBT = setTimeout(() => { reactBT = null; broadcast(); }, 500);
      });
      return;
    }

    // --- Tela do público ---
    if (role === 'screen') {
      socket.on('ended', ({ uid: u, metrics } = {}) => { if (S.current && S.current.uid === u) finishSong(metrics); });
      socket.on('playerError', ({ uid: u, code } = {}) => {
        if (!S.current || S.current.uid !== u) return;
        const it = S.current.item;
        // tenta outra versão da mesma música antes de desistir
        if (it.source === 'yt' && it.alts && it.alts.length) {
          const alt = it.alts.shift();
          it.videoId = alt.videoId; it.thumb = alt.thumb || it.thumb; if (alt.duration) it.duration = alt.duration;
          io.to('operators').emit('toast', `Essa versão de “${it.title}” não toca fora do YouTube. Tentando outra versão…`);
          io.to('screens').emit('notice', 'Essa versão não pode tocar aqui. Tentando outra…');
          S.current.uid = uid(); S.current.reactions = 0; S.current.reactionCounts = {};
          startPlaying();
          return;
        }
        io.to('operators').emit('toast', `“${it.title}” não pode ser tocada fora do YouTube (erro ${code}). Pulando…`);
        io.to('screens').emit('notice', `“${it.title}” não pode tocar fora do YouTube. Pulando…`);
        S.current.ended = true;
        D.history.push({ id: uid(), key: songKey(S.current.item), item: S.current.item, singer: S.current.item.singer, score: null, at: now(), partyId: S.party.id, skipped: true });
        playNext();
      });
      socket.on('photo', ({ historyId, dataUrl } = {}) => savePhoto(historyId, dataUrl));
      socket.on('devices', (list) => { S.devices = list; io.to('operators').emit('devices', list); });
      socket.on('micLevel', (lvl) => io.to('operators').emit('micLevel', lvl));
      socket.on('pos', ({ uid: u, t, paused } = {}) => {
        if (!S.current || S.current.uid !== u || typeof t !== 'number') return;
        S.current.pos = { t, paused: !!paused, at: now() };
        if (D.settings.lyricsOnPhone) io.to('lyrics').emit('lyrics:pos', { uid: u, t, paused: !!paused });
      });
      socket.on('control', (cmd) => handleControl(cmd)); // atalhos de teclado na tela
      socket.on('screen:ranking', () => showRanking());
      return;
    }

    // --- Operador ---
    if (S.devices) socket.emit('devices', S.devices);
    socket.on('control', (cmd) => handleControl(cmd));
    socket.on('add', (item, singer, opts, cb) => { const r = addToQueue(item || {}, { singer, duet: opts && opts.duet, top: opts && opts.top }); cb && cb(r ? { ok: true } : { error: 'Música indisponível' }); });
    socket.on('queue:duet', ({ id, duet }) => { const q = S.queue.find(q => q.id === id); if (q) { q.duet = String(duet || '').slice(0, 40); broadcast(); } });
    socket.on('msg:approve', (id) => { const i = MSG.pending.findIndex(m => m.id === id); if (i >= 0) { approveMsg(MSG.pending.splice(i, 1)[0]); broadcast(); } });
    socket.on('msg:reject', (id) => {
      const i = MSG.pending.findIndex(m => m.id === id); if (i < 0) return;
      const [m] = MSG.pending.splice(i, 1);
      io.to('guests').emit('msg:status', { clientId: m.clientId, id: m.id, status: 'rejected' });
      broadcast();
    });
    socket.on('msg:approveAll', () => { for (const m of MSG.pending.splice(0)) approveMsg(m); broadcast(); });
    socket.on('msg:resend', (id) => { const m = MSG.shown.find(x => x.id === id); if (m) io.to('screens').emit('message', { name: m.name, text: m.text }); });
    socket.on('msg:operator', (text) => { text = String(text || '').trim().slice(0, 120); if (text) { const m = { id: uid(), name: '📢', text, clientId: null, at: now() }; approveMsg(m); broadcast(); } });
    socket.on('ranking:show', () => { if (!showRanking()) socket.emit('toast', 'Espere a música atual acabar para mostrar o ranking no telão.'); });
    socket.on('queue:remove', (id) => { S.queue = S.queue.filter(q => q.id !== id); broadcast(); });
    socket.on('queue:move', ({ id, dir }) => {
      const i = S.queue.findIndex(q => q.id === id); if (i < 0) return;
      const [it] = S.queue.splice(i, 1);
      const j = dir === 'top' ? 0 : dir === 'up' ? Math.max(0, i - 1) : dir === 'down' ? Math.min(S.queue.length, i + 1) : i;
      S.queue.splice(j, 0, it); broadcast();
    });
    socket.on('queue:singer', ({ id, singer }) => { const q = S.queue.find(q => q.id === id); if (q) { q.singer = String(singer).slice(0, 40); broadcast(); } });
    socket.on('queue:clear', () => { S.queue = []; broadcast(); });

    socket.on('settings', (patch) => {
      const prevFolders = JSON.stringify(D.settings.localFolders);
      for (const [k, v] of Object.entries(patch || {})) {
        if (k in D.settings) D.settings[k] = (typeof v === 'object' && v && !Array.isArray(v)) ? { ...D.settings[k], ...v } : v;
      }
      store.save();
      if (JSON.stringify(D.settings.localFolders) !== prevFolders) scanAll();
      onSettings(D.settings);
      io.to('screens').emit('settings', D.settings);
      broadcast();
    });
    socket.on('rescan', () => { scanAll(); broadcast(); });
    socket.on('openImportDir', () => onScreenCommand({ type: 'openPath', path: importDir }));

    // Playlists
    socket.on('playlist:create', (name) => { D.playlists.push({ id: uid(), name: String(name || 'Nova playlist').slice(0, 60), items: [] }); store.save(); broadcast(); });
    socket.on('playlist:rename', ({ id, name }) => { const p = D.playlists.find(p => p.id === id); if (p) { p.name = String(name).slice(0, 60); store.save(); broadcast(); } });
    socket.on('playlist:delete', (id) => { D.playlists = D.playlists.filter(p => p.id !== id); store.save(); broadcast(); });
    socket.on('playlist:add', ({ id, item }) => {
      const p = D.playlists.find(p => p.id === id); if (!p || !item) return;
      const k = songKey(item);
      if (!p.items.some(i => songKey(i) === k)) p.items.push({ source: item.source, videoId: item.videoId, localId: item.localId, title: item.title, thumb: item.thumb, duration: item.duration, audioOnly: item.audioOnly });
      store.save(); broadcast();
    });
    socket.on('playlist:removeItem', ({ id, index }) => { const p = D.playlists.find(p => p.id === id); if (p) { p.items.splice(index, 1); store.save(); broadcast(); } });
    socket.on('playlist:enqueue', ({ id, shuffle }) => {
      const p = D.playlists.find(p => p.id === id); if (!p) return;
      const items = shuffle ? p.items.slice().sort(() => Math.random() - 0.5) : p.items;
      for (const it of items) addToQueue(it, { singer: '' });
    });

    // Torneio
    socket.on('tournament:create', ({ name, participants }) => {
      D.tournament = { id: uid(), name: String(name || 'Torneio').slice(0, 60), active: true, finished: false, createdAt: now(), participants: (participants || []).map(n => String(n).trim()).filter(Boolean).slice(0, 64).map(n => ({ name: n.slice(0, 40), scores: [] })) };
      store.save(); broadcast();
    });
    socket.on('tournament:addParticipant', (n) => { if (D.tournament && n) { D.tournament.participants.push({ name: String(n).trim().slice(0, 40), scores: [] }); store.save(); broadcast(); } });
    socket.on('tournament:removeParticipant', (n) => { if (D.tournament) { D.tournament.participants = D.tournament.participants.filter(p => p.name !== n); store.save(); broadcast(); } });
    socket.on('tournament:finish', () => {
      if (!D.tournament) return;
      D.tournament.finished = true; D.tournament.active = false; store.save();
      clearPhase();
      const prev = S.phase;
      S.phase = 'podium'; S.phaseEndsAt = now() + 25000;
      broadcast();
      phaseTimer = setTimeout(() => { if (S.phase === 'podium') { if (prev === 'playing' || prev === 'result') S.phase = 'idle'; playNext(); } }, 25000);
    });
    socket.on('tournament:showPodium', () => { S.phase = 'podium'; clearPhase(); S.phaseEndsAt = now() + 20000; phaseTimer = setTimeout(playNext, 20000); broadcast(); });
    socket.on('tournament:close', () => { D.tournament = null; store.save(); broadcast(); });

    // Festa / estatísticas / fotos
    socket.on('party:new', (name) => { newParty(name); broadcast(); });
    socket.on('photo:delete', (id) => {
      const p = D.photos.find(p => p.id === id); if (!p) return;
      try { fs.unlinkSync(path.join(photosDir, p.file)); } catch (e) { /* já removida */ }
      D.photos = D.photos.filter(x => x.id !== id); store.save(); broadcast();
    });
    socket.on('history:clear', () => { D.history = []; store.save(); broadcast(); });
    socket.on('screenCommand', (cmd) => onScreenCommand(cmd));
  });

  function handleControl(cmd) {
    if (!cmd || !cmd.type) return;
    switch (cmd.type) {
      case 'skip':
        if (S.phase === 'voting') { finalizeVote(); break; }
        if (S.phase === 'ranking') { clearPhase(); playNext(); break; }
        if (S.phase === 'standby' || S.phase === 'result' || S.phase === 'podium') { clearPhase(); if (S.phase === 'standby') { S.current.ended = true; } playNext(); }
        else if (S.phase === 'playing') finishSong(null, { skipped: true });
        else playNext();
        break;
      case 'startNow': if (S.phase === 'standby') startPlaying(); else if (S.phase === 'idle') playNext(); break;
      case 'playPause':
        if (S.phase === 'idle') { playNext(); break; }
        if (S.phase === 'standby') { startPlaying(); break; }
        if (S.phase !== 'playing') break;
        S.paused = !S.paused;
        io.to('screens').emit('control', { type: S.paused ? 'pause' : 'resume' });
        if (S.paused && S.current && S.current.pos) {
          // avisa os celulares na hora, sem esperar a próxima atualização da tela
          const p = S.current.pos, t = p.paused ? p.t : p.t + (now() - p.at) / 1000;
          S.current.pos = { t, paused: true, at: now() };
          io.to('lyrics').emit('lyrics:pos', { uid: S.current.uid, t, paused: true });
        }
        broadcast();
        break;
      case 'restart': io.to('screens').emit('control', { type: 'restart' }); break;
      case 'finish': if (S.phase === 'playing') io.to('screens').emit('control', { type: 'finish' }); break;
      case 'pitch': {
        if (!S.current) break;
        const v = Math.max(-6, Math.min(6, cmd.value !== undefined ? Number(cmd.value) : S.current.pitch + Number(cmd.delta || 0)));
        S.current.pitch = v;
        io.to('screens').emit('control', { type: 'pitch', value: v });
        broadcast();
        break;
      }
      case 'volume': {
        const v = Math.max(0, Math.min(100, cmd.value !== undefined ? Number(cmd.value) : D.settings.volume + Number(cmd.delta || 0)));
        D.settings.volume = v; store.save();
        io.to('screens').emit('control', { type: 'volume', value: v });
        broadcast();
        break;
      }
      case 'toggleQR': D.settings.showQR = !D.settings.showQR; store.save(); broadcast(); break;
      case 'fullscreen': onScreenCommand({ type: 'fullscreen' }); break;
    }
  }

  // ---------- Inicia escutando (procura porta livre) ----------
  let actualPort = port;
  await new Promise((resolve, reject) => {
    const tryListen = (p, attempts) => {
      server.once('error', (e) => { if (e.code === 'EADDRINUSE' && attempts > 0) tryListen(p + 1, attempts - 1); else reject(e); });
      server.listen(p, '0.0.0.0', () => { actualPort = p; resolve(); });
    };
    tryListen(port, 20);
  });

  return {
    port: actualPort, token, store,
    get settings() { return D.settings; },
    close: () => { store.flush(); server.close(); },
    flush: () => store.flush(),
  };
}

module.exports = { startServer };
