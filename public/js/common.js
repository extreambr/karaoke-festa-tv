// Utilidades compartilhadas pelas três telas
const QS = new URLSearchParams(location.search);
const TOKEN = QS.get('token') || '';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

function applyTheme(settings) {
  if (!settings) return;
  const r = document.documentElement.style;
  const c = settings.colors || {};
  if (c.primary) r.setProperty('--primary', c.primary);
  if (c.accent) r.setProperty('--accent', c.accent);
  if (c.bg) r.setProperty('--bg', c.bg);
  r.setProperty('--bg-image', settings.background ? `url("${settings.background}")` : 'none');
}

function thumbOf(item) {
  if (item.thumb) return item.thumb;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#2a2150"/><text x="8" y="6.2" font-size="4" text-anchor="middle">🎵</text></svg>');
}

function fmtDate(ts) { return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }

const SCORE_MSG = (s) => s >= 95 ? 'LENDÁRIO!' : s >= 85 ? 'ARRASOU!' : s >= 70 ? 'MANDOU BEM!' : s >= 50 ? 'BOA!' : 'CORAGEM É TUDO!';

const KEY_LABEL = (code) => ({ Space: 'Espaço', Equal: '+ / =', Minus: '-', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Escape: 'Esc' }[code]
  || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ') || code);

const SHORTCUT_NAMES = {
  playPause: 'Tocar / pausar', skip: 'Pular música', restart: 'Reiniciar música', pitchUp: 'Subir tom', pitchDown: 'Baixar tom',
  volUp: 'Aumentar volume', volDown: 'Diminuir volume', toggleQR: 'Mostrar/ocultar QR Code', fullscreen: 'Tela cheia (público)',
};

function shortcutToControl(action) {
  return {
    playPause: { type: 'playPause' }, skip: { type: 'skip' }, restart: { type: 'restart' },
    pitchUp: { type: 'pitch', delta: 1 }, pitchDown: { type: 'pitch', delta: -1 },
    volUp: { type: 'volume', delta: 5 }, volDown: { type: 'volume', delta: -5 },
    toggleQR: { type: 'toggleQR' }, fullscreen: { type: 'fullscreen' },
  }[action];
}

function bindShortcuts(getShortcuts, send) {
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable) return;
    if (window.__recordingShortcut) return;
    const map = getShortcuts() || {};
    const action = Object.keys(map).find(a => map[a] === e.code);
    if (!action) return;
    e.preventDefault();
    send(shortcutToControl(action), action);
  });
}

const singerLabel = (it) => [it && it.singer, it && it.duet].map(x => String(x || '').trim()).filter(Boolean).join(' & ');

// Junta outras versões da mesma busca: se uma não tocar fora do YouTube, o telão tenta a próxima
const withAlts = (item, results) => (item && item.source === 'yt')
  ? { ...item, alts: (results || []).filter(r => r.source === 'yt' && r.videoId !== item.videoId).slice(0, 4).map(r => ({ videoId: r.videoId, title: r.title, thumb: r.thumb, duration: r.duration })) }
  : item;
