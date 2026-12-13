// Acervo local: varre as pastas, entende MP3+G (CDG), descompacta ZIPs
// e converte formatos que o player não abre (AVI, WMV, MPG, VOB...) para MP4.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const VIDEO = new Set(['.mp4', '.webm', '.mkv', '.m4v', '.mov', '.ogv']);
const AUDIO = new Set(['.mp3', '.m4a', '.ogg', '.oga', '.wav', '.flac', '.aac', '.opus']);
const CONVERT = new Set(['.avi', '.wmv', '.mpg', '.mpeg', '.vob', '.flv', '.3gp', '.divx', '.xvid', '.ts', '.mts', '.m2ts', '.asf', '.rm', '.rmvb', '.dat', '.wma']);
const UNSUPPORTED = new Set(['.kar', '.mid', '.midi', '.kfn', '.kok', '.kmp', '.lrc', '.st3', '.bin']);
const ACCEPT = [...VIDEO, ...AUDIO, ...CONVERT, '.cdg', '.zip'];

// Remove acentos sem depender de String.normalize (o Node do Android vem sem tabelas Unicode completas)
const ACC = { á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a', é: 'e', è: 'e', ê: 'e', ë: 'e', í: 'i', ì: 'i', î: 'i', ï: 'i', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n', ý: 'y', ÿ: 'y' };
function norm(s) {
  return (s || '').toLowerCase().replace(/[áàâãäåéèêëíìîïóòôõöúùûüçñýÿ]/g, c => ACC[c]).replace(/[^a-z0-9 ]+/g, ' ');
}
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const cleanTitle = (file) => path.basename(file, path.extname(file)).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

let _ff;
function ffmpegPath() {
  if (_ff !== undefined) return _ff;
  try { _ff = require('ffmpeg-static'); if (_ff) _ff = _ff.replace('app.asar', 'app.asar.unpacked'); if (_ff && !fs.existsSync(_ff)) _ff = null; } catch (e) { _ff = null; }
  return _ff;
}
// Sem o conversor (ex.: versão para TV), formatos que precisam de conversão não são aceitos
const acceptList = () => ffmpegPath() ? ACCEPT : ACCEPT.filter(e => !CONVERT.has(e));

class Library {
  constructor(cacheDir) {
    this.cacheDir = cacheDir;
    this.zipDir = path.join(cacheDir, 'zips');
    this.convDir = path.join(cacheDir, 'convertidos');
    fs.mkdirSync(this.zipDir, { recursive: true });
    fs.mkdirSync(this.convDir, { recursive: true });
    this.items = new Map();
    this.scanning = false;
    this.lastScan = null;
    this.stats = { video: 0, audio: 0, cdg: 0, converting: 0, failed: 0, unsupported: 0, unsupportedExt: {} };
    this.queue = [];      // arquivos aguardando conversão
    this.converting = null;
    this.failed = new Set();
    this.onChange = () => {};
    this._folders = [];
  }

  async scan(folders) {
    this._folders = folders || [];
    if (this.scanning) { this._rescan = true; return this.items.size; }
    this.scanning = true;
    const found = new Map();
    const st = { video: 0, audio: 0, cdg: 0, converting: 0, failed: 0, unsupported: 0, unsupportedExt: {} };
    const pendingConv = [];

    const add = (it) => { it.key = norm(it.title + ' ' + it.folder); found.set(it.id, it); };

    const walk = async (dir, depth) => {
      if (depth > 10 || found.size > 100000) return;
      let entries;
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
      const files = new Map(); // nome-base minúsculo -> {ext: caminho}
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (!e.name.startsWith('.')) await walk(full, depth + 1); continue; }
        const ext = path.extname(e.name).toLowerCase();
        const base = path.basename(e.name, path.extname(e.name)).toLowerCase();
        if (!files.has(base)) files.set(base, {});
        files.get(base)[ext] = full;
      }
      const folder = path.basename(dir);
      for (const group of files.values()) {
        // MP3+G: arquivo .cdg com áudio de mesmo nome
        if (group['.cdg']) {
          const audioExt = ['.mp3', '.ogg', '.m4a', '.wav', '.flac', '.aac'].find(x => group[x]);
          if (audioExt) {
            const cdg = group['.cdg'];
            add({ id: hash(cdg), kind: 'cdg', file: group[audioExt], cdg, title: cleanTitle(cdg), folder });
            st.cdg++;
            delete group[audioExt];
          }
          delete group['.cdg'];
        }
        for (const [ext, full] of Object.entries(group)) {
          if (VIDEO.has(ext)) { add({ id: hash(full), kind: 'video', file: full, title: cleanTitle(full), folder }); st.video++; }
          else if (AUDIO.has(ext)) { add({ id: hash(full), kind: 'audio', file: full, title: cleanTitle(full), folder }); st.audio++; }
          else if (CONVERT.has(ext) && !ffmpegPath()) { st.unsupported++; st.unsupportedExt[ext] = (st.unsupportedExt[ext] || 0) + 1; }
          else if (CONVERT.has(ext)) {
            const out = path.join(this.convDir, hash(full) + (ext === '.wma' ? '.m4a' : '.mp4'));
            if (fs.existsSync(out)) {
              add({ id: hash(full), kind: ext === '.wma' ? 'audio' : 'video', file: out, original: full, title: cleanTitle(full), folder });
              ext === '.wma' ? st.audio++ : st.video++;
            } else if (this.failed.has(full)) st.failed++;
            else { pendingConv.push({ src: full, out, ext, folder }); st.converting++; }
          } else if (ext === '.zip') {
            await this.extractZip(full);
          } else if (UNSUPPORTED.has(ext)) {
            st.unsupported++; st.unsupportedExt[ext] = (st.unsupportedExt[ext] || 0) + 1;
          }
        }
      }
    };

    for (const f of this._folders) await walk(f, 0);
    await walk(this.zipDir, 0); // conteúdo dos ZIPs
    this.items = found;
    this.stats = st;
    this.scanning = false;
    this.lastScan = Date.now();
    // fila de conversão
    const queued = new Set(this.queue.map(q => q.src));
    for (const p of pendingConv) if (!queued.has(p.src) && (!this.converting || this.converting.src !== p.src)) this.queue.push(p);
    this.pump();
    this.onChange();
    if (this._rescan) { this._rescan = false; return this.scan(this._folders); }
    return found.size;
  }

  async extractZip(zipPath) {
    let stat; try { stat = fs.statSync(zipPath); } catch (e) { return; }
    const dest = path.join(this.zipDir, hash(zipPath + stat.size + stat.mtimeMs));
    if (fs.existsSync(dest)) return;
    try {
      const AdmZip = require('adm-zip');
      const zip = new AdmZip(zipPath);
      const tmp = dest + '.tmp';
      fs.mkdirSync(tmp, { recursive: true });
      for (const e of zip.getEntries()) {
        if (e.isDirectory) continue;
        const ext = path.extname(e.entryName).toLowerCase();
        if (!ACCEPT.includes(ext) || ext === '.zip') continue;
        const name = path.basename(e.entryName).replace(/[<>:"|?*]/g, '_');
        fs.writeFileSync(path.join(tmp, name), e.getData());
      }
      fs.renameSync(tmp, dest);
      // dá o nome do ZIP à pasta, para a busca encontrar pelo nome do pacote
      fs.writeFileSync(path.join(dest, '.origem'), zipPath);
    } catch (e) { console.warn('ZIP inválido', zipPath, e.message); }
  }

  pump() {
    if (this.converting || !this.queue.length) return;
    const ff = ffmpegPath();
    if (!ff) { this.queue = []; return; }
    const job = this.queue.shift();
    this.converting = job;
    const tmp = job.out + '.part' + path.extname(job.out);
    const args = job.ext === '.wma'
      ? ['-y', '-i', job.src, '-vn', '-c:a', 'aac', '-b:a', '192k', tmp]
      : ['-y', '-i', job.src, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp];
    const p = spawn(ff, args, { windowsHide: true });
    p.stderr.on('data', () => {});
    p.on('close', (code) => {
      this.converting = null;
      if (code === 0 && fs.existsSync(tmp)) {
        fs.renameSync(tmp, job.out);
        const kind = job.ext === '.wma' ? 'audio' : 'video';
        const it = { id: hash(job.src), kind, file: job.out, original: job.src, title: cleanTitle(job.src), folder: job.folder };
        it.key = norm(it.title + ' ' + it.folder);
        this.items.set(it.id, it);
        this.stats[kind]++;
      } else {
        try { fs.unlinkSync(tmp); } catch (e) { /* nada */ }
        this.failed.add(job.src); this.stats.failed++;
      }
      this.stats.converting = Math.max(0, this.stats.converting - 1);
      this.onChange();
      this.pump();
    });
  }

  search(q, limit = 40) {
    const terms = norm(q).split(' ').filter(Boolean);
    if (!terms.length) return [];
    const out = [];
    for (const it of this.items.values()) {
      if (terms.every(t => it.key.includes(t))) {
        out.push({ source: 'local', localId: it.id, title: it.title, channel: it.kind === 'cdg' ? 'Meu acervo • MP3+G' : 'Meu acervo', duration: '', thumb: '', audioOnly: it.kind === 'audio', kind: it.kind });
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  get(id) { return this.items.get(id); }

  summary() {
    return { total: this.items.size, ...this.stats, scanning: this.scanning, convertingNow: this.converting ? path.basename(this.converting.src) : null, queue: this.queue.length };
  }
}

module.exports = { Library, ACCEPT, acceptList };
