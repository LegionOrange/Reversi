import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { packInvite, unpackInvite, inviteLink, tokenFromUrl } from '../src/mpcodec.js';

const here = dirname(fileURLToPath(import.meta.url));

const FAKE_SDP = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=ice-ufrag:4ZcD',
  'a=ice-pwd:2P1vU68GeYSBAjD5eGrnxo',
  'a=fingerprint:sha-256 76:AD:45:73:13:A2:F1:99:9E:BF:6F:0C:45:76:97:12:33:56:78:90:AB:CD:EF:12:34:56:78:9A:BC:DE:F0:11',
  'a=candidate:1 1 UDP 2122260223 192.168.1.42 54321 typ host',
  'a=candidate:2 1 UDP 1686052607 84.55.123.7 54322 typ srflx raddr 0.0.0.0 rport 0',
].join('\r\n');

test('invite-token roundtrips genom pack/unpack (deflate + base64url)', async () => {
  const token = await packInvite({ k: 'o', sdp: FAKE_SDP });
  assert.ok(token.length > 50, 'token ar komprimerat och icke-tomt');
  assert.ok(!/[+/=]/.test(token), 'base64url: inga +, / eller =-tecken');
  const payload = await unpackInvite(token);
  assert.equal(payload.k, 'o');
  assert.equal(payload.sdp, FAKE_SDP);
  assert.equal(payload.v, 1);
});

test('svarslank (k=a) roundtrips aven med stor SDP', async () => {
  const big = FAKE_SDP + '\r\n' + Array.from({ length: 20 }, (_, i) => `a=candidate:${i + 3} 1 UDP 250 10.0.0.${i} 5500${i} typ host`).join('\r\n');
  const token = await packInvite({ k: 'a', sdp: big });
  const payload = await unpackInvite(token);
  assert.equal(payload.k, 'a');
  assert.equal(payload.sdp, big);
  // pa riktig SDP (ca 1 kB) vinner deflate + base64url klart over ral text
  assert.ok(token.length < big.length, 'token ar mindre an den raliga SDP:n');
});

test('nyttolast kan inte overskriva versionsfaltet', async () => {
  const token = await packInvite({ k: 'o', sdp: 'x', v: 99 });
  const payload = await unpackInvite(token);
  assert.equal(payload.v, 1, 'v ar alltid aktuellt VERSION fran modulen');
});

test('skraptoken kastar (inte tyst ogiltig)', async () => {
  await assert.rejects(unpackInvite('definitivt-inte-en-token'));
  await assert.rejects(unpackInvite(''));
});

test('inviteLink + tokenFromUrl roundtrips med hash', async () => {
  const link = inviteLink('ABC123-_x', 'https://example.com/reversi/');
  assert.equal(link, 'https://example.com/reversi/#g=ABC123-_x');
  assert.equal(tokenFromUrl(link), 'ABC123-_x');
  assert.equal(tokenFromUrl(link + '#annat'), 'ABC123-_x', 'extra hash-fragment tolereras');
  assert.equal(tokenFromUrl('https://example.com/?x=1&g=ABC123'), 'ABC123', 'query-form tolereras');
  assert.equal(tokenFromUrl('https://example.com/'), null, 'utan token => null');
  assert.equal(tokenFromUrl(''), null);
});

test('main.js + index.html: multiplayer ar kopplad (regression)', () => {
  const main = readFileSync(join(here, '..', 'src', 'main.js'), 'utf8');
  const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
  const swSrc = readFileSync(join(here, '..', 'sw.js'), 'utf8');
  const i18n = readFileSync(join(here, '..', 'src', 'i18n.js'), 'utf8');

  assert.ok(main.includes("import * as mp from './mp.js'"), 'main.js importerar mp-modulen');
  assert.ok(main.includes("import { tokenFromUrl } from './mpcodec.js'"), 'main.js importerar codec');
  assert.ok(main.includes("mode === 'mp'"), 'main.js har en mp-gren i spelflodet');
  // desync-skydd: fjarrdrag som anlander under egen animation kooas och pumpas
  assert.ok(main.includes('mpMoveQueue.push'), 'fjarrdrag kooas');
  assert.ok(main.includes('mpApplyRemote('), 'koade drag appliceras via mpApplyRemote');
  assert.ok(/await playTurn\(\);\n  if \(mode === 'mp' && !gameOver && turn !== humanColor && mpMoveQueue/.test(main), 'kon pumpas nar turen slagit om');
  assert.ok(html.includes('id="mp"'), 'index.html har multiplayer-overlay');
  assert.ok(html.includes('id="mp-invite-link"'), 'index.html visar inbjudningslanken');
  assert.ok(html.includes('id="mp-reply-link"'), 'index.html visar svarslanken');
  assert.ok(/const CACHE = 'reversi3d-v\d+';/.test(swSrc), 'sw.js har versionerad cachenyckel');
  const srcFiles = readdirSync(join(here, '..', 'src')).filter((f) => f.endsWith('.js'));
  for (const f of srcFiles) {
    assert.ok(swSrc.includes(`./src/${f}`), `sw.js cachar src/${f}`);
  }

  // i18n-paritet: alla mp-nycklar maste finnas i bade en och sv
  const langs = { en: i18n.indexOf('  en: {'), sv: i18n.indexOf('  sv: {') };
  for (const key of ['mp:', 'mp_host:', 'mp_create:', 'mp_connect:', 'mp_rematch:', 'turn_mp:', 'diff_human:']) {
    const bare = key.replace(/:$/, '');
    for (const lang of Object.keys(langs)) {
      const start = langs[lang];
      const end = lang === 'en' ? langs.sv : i18n.length;
      const section = i18n.slice(start, end);
      assert.ok(section.includes(`    ${bare}:`), `i18n ${lang} saknar nyckel ${bare}`);
    }
  }
});

test('mp.js: sessioner ar stangda korrekt (kallade en gang, idempotenta)', async () => {
  const src = readFileSync(join(here, '..', 'src', 'mp.js'), 'utf8');
  assert.ok(src.includes('createDataChannel'), 'vard skapar datakanal');
  assert.ok(src.includes('ondatachannel'), 'gast lyssnar pa datakanal');
  assert.ok(src.includes("packInvite({ k: 'o'"), 'inbjudan packas som offer');
  assert.ok(src.includes("packInvite({ k: 'a'"), 'svar packas som answer');
  assert.ok(src.includes("payload.k !== 'a'"), 'varden avvisar svarslank utan k=a');
  assert.ok(src.includes("payload.k !== 'o'"), 'gasten avvisar lank utan k=o');
  assert.ok(/st\.closed = true;/.test(src) && /st\.dc\?\.close\(\)/.test(src), 'close ar idempotent');
});
