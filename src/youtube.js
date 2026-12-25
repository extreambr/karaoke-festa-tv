// Busca no YouTube: usa a API oficial se houver chave; senão lê a página de resultados.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const cache = new Map();
const https = require('https');

// GET simples com o módulo https (funciona em qualquer Node, inclusive o do Android)
function httpGet(url, headers = {}, redirects = 3, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(httpGet(new URL(res.headers.location, url).toString(), headers, redirects - 1, timeout));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => req.destroy(new Error('Tempo esgotado')));
  });
}
const getJson = async (url) => JSON.parse((await httpGet(url)).text);

function walk(node, fn, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 40) return;
  if (Array.isArray(node)) { for (const n of node) walk(n, fn, depth + 1); return; }
  fn(node);
  for (const k of Object.keys(node)) walk(node[k], fn, depth + 1);
}

function text(t) {
  if (!t) return '';
  if (t.simpleText) return t.simpleText;
  if (t.runs) return t.runs.map(r => r.text).join('');
  return '';
}

function parseResults(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s)
    || html.match(/window\["ytInitialData"\]\s*=\s*(\{.+?\});/s)
    || html.match(/ytInitialData"?\]?\s*=\s*(\{.+?\});\s*(?:window|var|<\/script>)/s);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch (e) { return []; }
  const out = [];
  const seen = new Set();
  walk(data, (n) => {
    const v = n.videoRenderer;
    if (!v || !v.videoId || seen.has(v.videoId)) return;
    if (v.upcomingEventData) return;
    const length = text(v.lengthText);
    if (!length) return; // ao vivo / sem duração
    seen.add(v.videoId);
    out.push({
      source: 'yt',
      videoId: v.videoId,
      title: text(v.title),
      channel: text(v.ownerText || v.longBylineText),
      duration: length,
      thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    });
  });
  return out;
}

function isoDur(d) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || '');
  if (!m) return '';
  const h = +m[1] || 0, mi = +m[2] || 0, s = +m[3] || 0;
  return (h ? h + ':' + String(mi).padStart(2, '0') : mi) + ':' + String(s).padStart(2, '0');
}

async function searchApi(q, key) {
  const u = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=20&regionCode=BR&relevanceLanguage=pt&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`;
  const j = await getJson(u);
  if (!j.items) throw new Error(j.error?.message || 'Erro na API do YouTube');
  const ids = j.items.map(i => i.id.videoId).join(',');
  let durs = {};
  try {
    const j2 = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${encodeURIComponent(key)}`);
    for (const it of j2.items || []) durs[it.id] = isoDur(it.contentDetails.duration);
  } catch (e) { /* duração é opcional */ }
  const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return j.items.map(i => ({
    source: 'yt',
    videoId: i.id.videoId,
    title: decode(i.snippet.title),
    channel: decode(i.snippet.channelTitle),
    duration: durs[i.id.videoId] || '',
    thumb: `https://i.ytimg.com/vi/${i.id.videoId}/mqdefault.jpg`,
  }));
}

async function searchScrape(q) {
  const r = await httpGet(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=pt-BR&gl=BR`, {
    'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI',
  });
  return parseResults(r.text).slice(0, 20);
}

// O dono do vídeo pode proibir que ele toque fora do YouTube ("vídeo indisponível").
// O oEmbed responde 401/403/404 nesses casos: esses vídeos saem da busca.
const embedCache = new Map();
async function isEmbeddable(id) {
  if (embedCache.has(id)) return embedCache.get(id);
  try {
    const r = await httpGet(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { 'User-Agent': UA }, 2, 5000);
    const ok = r.status === 200;
    if (r.status === 200 || r.status === 401 || r.status === 403 || r.status === 404) embedCache.set(id, ok);
    return ok || ![401, 403, 404].includes(r.status);
  } catch (e) { return true; } // sem resposta: não esconde
}
async function onlyEmbeddable(items) {
  const flags = await Promise.all(items.map(i => isEmbeddable(i.videoId)));
  return items.filter((_, k) => flags[k]);
}

async function search(q, { apiKey = '', suffix = '' } = {}) {
  q = (q || '').trim();
  if (!q) return [];
  const full = suffix && !q.toLowerCase().includes(suffix.toLowerCase().replace('ê', 'e')) && !q.toLowerCase().includes(suffix.toLowerCase())
    ? `${q} ${suffix}` : q;
  const key = (apiKey ? 'a:' : 's:') + full.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.items;
  let items;
  if (apiKey) {
    try { items = await searchApi(full, apiKey); } catch (e) { items = await searchScrape(full); }
  } else {
    items = await searchScrape(full);
  }
  items = await onlyEmbeddable(items);
  cache.set(key, { at: Date.now(), items });
  return items;
}

module.exports = { search, parseResults, isEmbeddable };
