/* Multiplayer over WebRTC: direkt P2P mellan tva enheter, ingen egen server.
   Varden skapar en inbjudningslank, gaster oppnar den och skickar tillbaka en
   svarslank, darefter kopplas en ordnad datakanal upp (spelmeddelanden). */

import { packInvite, unpackInvite, inviteLink, tokenFromUrl } from './mpcodec.js';

const RTC_CONFIG = {
  iceServers: [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
      ],
    },
  ],
};

const GATHER_TIMEOUT = 3500;
const HEARTBEAT_MS = 5000;
const HEARTBEAT_MISS_LIMIT = 3;

export function supported() {
  return typeof RTCPeerConnection !== 'undefined' && typeof CompressionStream !== 'undefined';
}

/* Vantar pa att ICE-insamlingen blir klar (eller timeout, kandidaterna hinner
   sallan mer an nagon sekund men vi vill aldrig lasa fast flodet). */
function gatherIce(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(finish, GATHER_TIMEOUT);
  });
}

/* Sessionswrapper runter en datakanal med hjartslag (ping/pong).
   handlers: { onOpen, onMessage, onClose } */
function makeSession(pc, handlers) {
  const st = { dc: null, open: false, closed: false, hb: null, miss: 0 };
  const down = (reason) => {
    if (st.closed) return;
    st.closed = true;
    st.open = false;
    if (st.hb) clearInterval(st.hb);
    st.hb = null;
    handlers.onClose?.(reason);
  };
  const handle = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (obj.t === 'ping') {
      session.send({ t: 'pong' });
      return;
    }
    if (obj.t === 'pong') {
      st.miss = 0;
      return;
    }
    handlers.onMessage?.(obj);
  };
  const session = {
    get open() {
      return st.open && !st.closed;
    },
    setChannel(dc) {
      if (st.dc) return;
      st.dc = dc;
      dc.onmessage = (e) => {
        if (st.closed) return;
        try {
          handle(JSON.parse(e.data));
        } catch {
          /* skräpmeddelande ignoreras */
        }
      };
      dc.onopen = () => {
        if (st.closed) return;
        st.open = true;
        st.miss = 0;
        if (st.hb) clearInterval(st.hb);
        st.hb = setInterval(() => {
          if (st.closed) return;
          st.miss++;
          if (st.miss > HEARTBEAT_MISS_LIMIT) {
            down('timeout');
            return;
          }
          session.send({ t: 'ping' });
        }, HEARTBEAT_MS);
        handlers.onOpen?.();
      };
      dc.onclose = () => down('channel');
      dc.onerror = () => down('channel');
    },
    send(obj) {
      if (st.dc && st.dc.readyState === 'open' && !st.closed) {
        st.dc.send(JSON.stringify(obj));
      }
    },
    close() {
      st.closed = true;
      st.open = false;
      if (st.hb) clearInterval(st.hb);
      st.hb = null;
      try {
        st.dc?.close();
      } catch {
        /* redan stangd */
      }
      try {
        pc.close();
      } catch {
        /* redan stangd */
      }
    },
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') down('connection');
  };
  return session;
}

/* Vard: skapar offer och returnerar inbjudningslank + fardig session.
   acceptAnswer(svarslank) kopplar upp kanalen nar vannen svarat. */
export async function createInvite(handlers) {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  const dc = pc.createDataChannel('reversi', { ordered: true });
  const session = makeSession(pc, handlers || {});
  session.setChannel(dc);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await gatherIce(pc);
  const token = await packInvite({ k: 'o', sdp: pc.localDescription.sdp });
  return {
    inviteLink: inviteLink(token),
    session,
    async acceptAnswer(replyLink) {
      const token = tokenFromUrl(replyLink);
      if (!token) throw new Error('Ingen svarstoken i lanken');
      const payload = await unpackInvite(token);
      if (payload.k !== 'a') throw new Error('Lanken ar inte en svarslank');
      await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
    },
  };
}

/* Gast: oppnar en inbjudningslank och returnerar svarslank + session.
   Kanalen triggar onOpen nar varden klistrat in svaret. */
export async function acceptInvite(link, handlers) {
  const token = tokenFromUrl(link);
  if (!token) throw new Error('ingen inbjudningstoken i lanken');
  const payload = await unpackInvite(token);
  if (payload.k !== 'o') throw new Error('lanken ar inte en inbjudan');
  const pc = new RTCPeerConnection(RTC_CONFIG);
  const session = makeSession(pc, handlers || {});
  pc.ondatachannel = (e) => session.setChannel(e.channel);
  await pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await gatherIce(pc);
  const replyToken = await packInvite({ k: 'a', sdp: pc.localDescription.sdp });
  return { replyLink: inviteLink(replyToken), session };
}
