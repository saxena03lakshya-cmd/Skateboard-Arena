/**
 * Fallback transport for multiplayer when a direct WebRTC link can't be made
 * (strict NATs, mobile carriers, school/office networks).
 *
 * A tiny MQTT 3.1.1 client over WebSocket, talking to free public brokers.
 * Messages are small JSON objects (QoS 0). Anyone who knows a room's topic could
 * read it, which is fine for skater positions and names, but nothing private
 * should ever be sent through here.
 */

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const enc = new TextEncoder();
const dec = new TextDecoder();

function str(s) {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

function packet(type, body) {
  const len = [];
  let n = body.length;
  do {
    let byte = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) byte |= 128;
    len.push(byte);
  } while (n > 0);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = type;
  out.set(len, 1);
  out.set(body, 1 + len.length);
  return out;
}

/**
 * Connect to one broker. Resolves to { url, open, on('message'|'close', fn), subscribe, publish, close }
 * once the broker accepts us, or rejects after `timeout` ms.
 */
export function connectBroker(url, timeout = 6000) {
  return new Promise((resolve, reject) => {
    let ws;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch (e) {
      reject(e);
      return;
    }
    ws.binaryType = 'arraybuffer';
    let buf = new Uint8Array(0);
    let ready = false;
    let packetId = 1;
    let ping = null;
    // handlers live in a map set through on(); a literal `onMessage: null` property let the
    // minifier decide it was always null and drop the calls in the production build
    const handlers = new Map();
    const client = {
      url,
      on(ev, fn) {
        handlers.set(ev, fn);
      },
      get open() {
        return ready && ws.readyState === 1;
      },
      subscribe(topic) {
        const id = packetId++ & 0xffff || 1;
        ws.send(packet(0x82, new Uint8Array([id >> 8, id & 255, ...str(topic), 0])));
      },
      publish(topic, obj) {
        if (ws.readyState !== 1) return;
        ws.send(packet(0x30, new Uint8Array([...str(topic), ...enc.encode(JSON.stringify(obj))])));
      },
      close() {
        clearInterval(ping);
        try {
          if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0]));
          ws.close();
        } catch {
          /* already closed */
        }
      },
    };
    const timer = setTimeout(() => {
      client.close();
      reject(new Error('broker timeout'));
    }, timeout);

    ws.onopen = () => {
      const id = 'pps-' + Math.random().toString(36).slice(2, 12);
      // protocol "MQTT", level 4, clean session, keep-alive 30 s, client id
      ws.send(packet(0x10, new Uint8Array([...str('MQTT'), 4, 0x02, 0, 30, ...str(id)])));
    };
    ws.onerror = () => {
      if (!ready) {
        clearTimeout(timer);
        reject(new Error('broker error'));
      }
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (!ready) {
        clearTimeout(timer);
        reject(new Error('broker closed'));
      } else if (handlers.has('close')) handlers.get('close')();
      ready = false;
    };
    ws.onmessage = (ev) => {
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(buf.length + chunk.length);
      merged.set(buf);
      merged.set(chunk, buf.length);
      buf = merged;
      // parse every complete packet in the buffer
      for (;;) {
        if (buf.length < 2) break;
        let mult = 1;
        let len = 0;
        let i = 1;
        let byte;
        do {
          if (i >= buf.length) return;
          byte = buf[i++];
          len += (byte & 127) * mult;
          mult *= 128;
        } while (byte & 128);
        if (buf.length < i + len) break;
        const type = buf[0] >> 4;
        const body = buf.subarray(i, i + len);
        if (type === 2) {
          // CONNACK
          if (body[1] === 0) {
            ready = true;
            clearTimeout(timer);
            ping = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array([0xc0, 0])), 20000);
            resolve(client);
          } else {
            clearTimeout(timer);
            reject(new Error('broker refused'));
            ws.close();
          }
        } else if (type === 3) {
          // PUBLISH (QoS 0, so no packet id)
          const tlen = (body[0] << 8) | body[1];
          const topic = dec.decode(body.subarray(2, 2 + tlen));
          const qos = (buf[0] >> 1) & 3;
          const start = 2 + tlen + (qos ? 2 : 0);
          let data;
          try {
            data = JSON.parse(dec.decode(body.subarray(start)));
          } catch {
            data = undefined; // not ours
          }
          if (data !== undefined && handlers.has('message')) {
            try {
              handlers.get('message')(topic, data);
            } catch (err) {
              console.error('[relay] handler error', err);
            }
          }
        }
        buf = buf.slice(i + len);
      }
    };
  });
}

/** First broker that answers, trying them all at once. */
export function connectAny(timeout = 6000) {
  return new Promise((resolve, reject) => {
    let failed = 0;
    let done = false;
    for (const url of BROKERS) {
      connectBroker(url, timeout).then(
        (c) => {
          if (done) c.close();
          else {
            done = true;
            resolve(c);
          }
        },
        () => {
          if (++failed === BROKERS.length && !done) reject(new Error('no broker reachable'));
        }
      );
    }
  });
}

/** Every broker that answers (the host listens on all of them so any guest can reach it). */
export async function connectAll(timeout = 6000) {
  const res = await Promise.allSettled(BROKERS.map((u) => connectBroker(u, timeout)));
  return res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

export const roomTopic = (code) => `pixelplaza-skate/v1/${code}`;
