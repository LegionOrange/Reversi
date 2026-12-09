/* Invite-kodning: packar WebRTC-SDP i en klickbar djuplänk (hash), helt utan server.
   Ren modul: inga DOM-beroenden, testbar i node. */

const VERSION = 1;

async function deflate(text) {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([text]).stream().pipeThrough(cs);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

function toB64Url(bytes) {
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(token) {
  let s = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* Packar en nyttolast (k + sdp) till en kompakt token. */
export async function packInvite(payload) {
  const json = JSON.stringify({ ...payload, v: VERSION });
  return toB64Url(await deflate(json));
}

/* Tolkar en token tillbaka till nyttolasten. Kastar vid skräp/oläsbar token. */
export async function unpackInvite(token) {
  const json = await inflate(fromB64Url(token));
  const data = JSON.parse(json);
  if (!data || typeof data !== 'object' || data.v !== VERSION) {
    throw new Error('unsupported invite version');
  }
  return data;
}

/* Bygger den klickbara länken av en token. Hashen följer med okrypterad till
   andra spelaren men innehåller bara komprimerat SDP, inga personuppgifter. */
export function inviteLink(token, baseUrl) {
  const base = baseUrl
    || (typeof location !== 'undefined' ? location.href.split('#')[0] : '');
  return base + '#g=' + token;
}

/* Läser ut token ur en URL, tolerant mot extra hash-fragment och query-parametrar. */
export function tokenFromUrl(url) {
  const u = String(url || '');
  for (const sep of ['#g=', '?g=', '&g=']) {
    const i = u.indexOf(sep);
    if (i !== -1) {
      let tok = u.slice(i + sep.length);
      const j = tok.indexOf('#');
      if (j !== -1) tok = tok.slice(0, j);
      tok = tok.trim();
      if (tok) return tok;
    }
  }
  return null;
}
