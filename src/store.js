// Persistência simples em JSON (sem dependências nativas)
const fs = require('fs');
const path = require('path');

const DEFAULT_SHORTCUTS = {
  playPause: 'Space',
  skip: 'KeyN',
  restart: 'KeyR',
  pitchUp: 'Equal',
  pitchDown: 'Minus',
  volUp: 'ArrowUp',
  volDown: 'ArrowDown',
  toggleQR: 'KeyQ',
  fullscreen: 'KeyF',
};

const DEFAULTS = {
  settings: {
    eventName: 'Karaokê',
    logo: '',
    background: '',
    colors: { primary: '#ff2e88', accent: '#ffd23f', bg: '#120a2a' },
    frameColor: '#ff2e88',
    scoring: { mode: 'volume', difficulty: 2 }, // volume | reactions | random | off ; 1 fácil 2 normal 3 difícil
    micDeviceId: '',
    micSensitivity: 5,
    cameraDeviceId: '',
    photo: { enabled: true, frame: true },
    standbySeconds: 10,
    resultSeconds: 12,
    autoplay: true,
    autoplayPlaylistId: '', // vazio = mais cantadas
    maxPerGuest: 3,
    localFolders: [],
    ytApiKey: '',
    searchSuffix: 'karaokê',
    showQR: true,
    lyricsOnPhone: true,
    tvVideoQuality: '720', // na TV: '720', '480' ou 'auto'
    guestHost: '', // IP usado no QR Code (vazio = automático)
    audienceVote: false,
    voteSeconds: 12,
    voteWeight: 50,
    messagesEnabled: true,
    messagesModeration: false,
    suggestions: true,
    shortcuts: DEFAULT_SHORTCUTS,
    startWithOS: false,
    volume: 80,
  },
  playlists: [],
  history: [],
  parties: [],
  photos: [],
  tournament: null,
  connections: [], // {partyId, clientId, name, at}
};

function deepMerge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]))
      ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'karaoke-data.json');
    fs.mkdirSync(dir, { recursive: true });
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* primeiro uso */ }
    this.data = deepMerge(DEFAULTS, raw);
    this.data.settings.shortcuts = { ...DEFAULT_SHORTCUTS, ...this.data.settings.shortcuts };
    this._t = null;
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this._t);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store, DEFAULT_SHORTCUTS };
