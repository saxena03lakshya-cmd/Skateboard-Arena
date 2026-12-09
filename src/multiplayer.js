import * as THREE from 'three';
import { view } from './viewport.js';
import { TRACKS } from './race.js';
import { connectAll, connectAny, roomTopic } from './relay.js';
import { applyThumb, displayName, isCharacter, DEFAULT_CHARACTER } from './characters.js';

export const MAX_PLAYERS = 7;
const PREFIX = 'pixelplaza-skate-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)
const SEND_HZ = 15;
// ?relay in the URL skips the direct link, to test (or force) the relay path
const FORCE_RELAY = typeof location !== 'undefined' && new URLSearchParams(location.search).has('relay');

function makeCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return c;
}

/**
 * Room-code multiplayer. One player hosts; everyone else connects to the host, and the host
 * relays positions between them. Up to seven skaters per room.
 */
export function createMultiplayer({ scene, createSkaterMesh, labelsLayer, getCharacter, onStart, onLeave }) {
  const $ = (id) => document.getElementById(id);
  const overlay = $('mp-overlay');
  const statusEl = $('mp-status');
  const nameEl = $('mp-name');
  const codeEl = $('mp-code');
  const listEl = $('mp-players');
  const roomEl = $('mp-room-code');

  const net = {
    peer: null,
    isHost: false,
    code: '',
    myId: '',
    hostConn: null, // guest -> host
    conns: new Map(), // host: peerId -> connection
    players: [], // [{ id, name, character }]
    track: 'space',
    laps: 3,
    racing: false,
    sendTimer: 0,
    relays: [], // host: broker connections
    guestRelay: null, // guest: broker connection when the direct link failed
    relayTimer: 0,
    joinTimer: 0,
    attempt: 0,
  };
  const local = { x: 0, y: 0, z: 0, h: 0, total: 0, fin: null };
  const remotes = new Map(); // id -> { mesh, tag, name, target, pos, h, total, fin }
  const projVec = new THREE.Vector3();

  try {
    nameEl.value = localStorage.getItem('pixelplaza.name') || `Skater${Math.floor(100 + Math.random() * 900)}`;
  } catch {
    nameEl.value = `Skater${Math.floor(100 + Math.random() * 900)}`;
  }

  const myName = () => (nameEl.value.trim() || 'Skater').slice(0, 14);
  const setStatus = (text, bad = false) => {
    statusEl.textContent = text;
    statusEl.classList.toggle('bad', bad);
  };
  const show = (view) => {
    overlay.classList.remove('hidden');
    $('mp-entry').classList.toggle('hidden', view !== 'entry');
    $('mp-lobby').classList.toggle('hidden', view !== 'lobby');
  };

  /* ---------- remote skaters ---------- */

  function syncRemotes() {
    const wanted = new Set(net.players.filter((p) => p.id !== net.myId).map((p) => p.id));
    for (const [id, r] of remotes) {
      if (!wanted.has(id)) {
        scene.remove(r.mesh.root);
        r.tag.remove();
        remotes.delete(id);
      }
    }
    for (const p of net.players) {
      if (p.id === net.myId) continue;
      let r = remotes.get(p.id);
      if (!r) {
        const mesh = createSkaterMesh({ character: p.character, accentColor: 0xffd166 });
        mesh.root.visible = false;
        scene.add(mesh.root);
        const tag = document.createElement('div');
        tag.className = 'skater-tag racer-tag';
        tag.style.display = 'none';
        labelsLayer.appendChild(tag);
        r = { mesh, tag, character: p.character, pos: new THREE.Vector3(), target: new THREE.Vector3(), h: 0, th: 0, total: 0, fin: null, seen: false };
        remotes.set(p.id, r);
      }
      if (r.character !== p.character) {
        r.character = p.character;
        r.mesh.setCharacter(p.character);
      }
      r.name = p.name;
      r.tag.textContent = p.name;
    }
  }

  function applyState(s) {
    const r = remotes.get(s.id);
    if (!r) return;
    r.target.set(s.x, s.y, s.z);
    r.th = s.h;
    r.total = s.total;
    r.fin = s.fin;
    if (!r.seen) {
      r.seen = true;
      r.pos.copy(r.target);
      r.h = r.th;
    }
  }

  /* ---------- lobby UI ---------- */

  function renderLobby() {
    roomEl.textContent = net.code;
    listEl.innerHTML = '';
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = net.players[i];
      const li = document.createElement('li');
      if (p) {
        const img = document.createElement('span');
        img.className = 'mp-thumb';
        applyThumb(img, p.character);
        img.title = displayName(p.character);
        img.alt = '';
        const span = document.createElement('span');
        span.textContent = p.name + (p.id === net.myId ? ' (you)' : '');
        li.append(img, span);
        if (i === 0) {
          const badge = document.createElement('b');
          badge.textContent = 'HOST';
          li.append(badge);
        }
      } else {
        li.className = 'empty';
        li.textContent = 'Open slot';
      }
      listEl.appendChild(li);
    }
    $('mp-count').textContent = `${net.players.length}/${MAX_PLAYERS}`;
    document.querySelectorAll('.mp-track').forEach((b) => {
      b.classList.toggle('active', b.dataset.track === net.track);
      b.disabled = !net.isHost;
    });
    document.querySelectorAll('.mp-laps').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.laps) === net.laps);
      b.disabled = !net.isHost;
    });
    $('mp-start').classList.toggle('hidden', !net.isHost);
    $('mp-start').textContent = net.players.length < 2 ? 'Start (waiting for friends…)' : `Start Race · ${net.players.length} skaters`;
    $('mp-wait').classList.toggle('hidden', net.isHost);
    $('mp-wait').textContent = `Waiting for the host to start · ${TRACKS[net.track].label} · ${net.laps} laps`;
  }

  /* ---------- networking ---------- */
  // Two transports. Direct WebRTC (PeerJS) is fastest; when a network blocks it, guests fall back
  // to relaying through a public MQTT broker (see relay.js). The host listens on both.

  const ICE = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] } };

  const send = (conn, msg) => {
    if (conn && conn.open) conn.send(msg);
  };
  const broadcast = (msg) => {
    for (const c of net.conns.values()) send(c, msg);
  };
  const lobbyMsg = () => ({ t: 'lobby', players: net.players, track: net.track, laps: net.laps });

  function pushLobby() {
    syncRemotes();
    renderLobby();
    if (net.isHost) broadcast(lobbyMsg());
  }

  async function openPeer(id, wait = 15000) {
    const { Peer } = await import('peerjs');
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id, ICE) : new Peer(ICE);
      const timer = setTimeout(() => {
        try {
          peer.destroy();
        } catch {
          /* ignore */
        }
        reject(new Error('timeout'));
      }, wait);
      peer.on('open', () => {
        clearTimeout(timer);
        resolve(peer);
      });
      peer.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  /** A connection-shaped object for the relay, so host and guest code treat both transports alike. */
  function relayConn(id, sendFn) {
    const handlers = { open: [], data: [], close: [], error: [] };
    const c = {
      peer: id,
      open: true,
      relay: true,
      lastSeen: performance.now(),
      on(ev, fn) {
        handlers[ev].push(fn);
      },
      emit(ev, arg) {
        for (const fn of handlers[ev]) fn(arg);
      },
      send: sendFn,
      close() {
        if (!c.open) return;
        c.open = false;
        c.emit('close');
      },
    };
    return c;
  }

  function saveName() {
    try {
      localStorage.setItem('pixelplaza.name', myName());
    } catch {
      /* not saved in private mode */
    }
  }

  function acceptConn(conn) {
    conn.on('open', () => {
      if (net.players.length >= MAX_PLAYERS || net.racing) {
        send(conn, { t: 'refused', why: net.racing ? 'A race is in progress. Try again in a minute.' : 'That room is full (7 skaters).' });
        setTimeout(() => conn.close(), 400);
        return;
      }
      net.conns.set(conn.peer, conn);
    });
    conn.on('data', (msg) => hostOnData(conn, msg));
    conn.on('close', () => dropPlayer(conn.peer));
    conn.on('error', () => dropPlayer(conn.peer));
  }

  async function startHostRelays(code) {
    const base = roomTopic(code);
    const brokers = await connectAll(6000);
    if (net.code !== code || !net.isHost) {
      for (const b of brokers) b.close();
      return 0;
    }
    net.relays = brokers;
    for (const b of brokers) {
      b.subscribe(`${base}/h`);
      b.on('message', (topic, env) => {
        if (!env || typeof env.from !== 'string' || !env.m || typeof env.m !== 'object') return;
        const id = 'r-' + env.from.slice(0, 24);
        let conn = net.conns.get(id);
        if (!conn) {
          if (env.m.t !== 'hello') return;
          const to = `${base}/c/${env.from}`;
          conn = relayConn(id, (msg) => b.publish(to, msg));
          acceptConn(conn);
          conn.emit('open');
          if (!net.conns.has(id)) return; // refused
        }
        conn.lastSeen = performance.now();
        if (env.m.t === 'bye') conn.close();
        else conn.emit('data', env.m);
      });
    }
    clearInterval(net.relayTimer);
    net.relayTimer = setInterval(() => {
      const now = performance.now();
      for (const c of net.conns.values()) {
        if (!c.relay) continue;
        if (now - c.lastSeen > 15000) c.close();
        else send(c, { t: 'ping' });
      }
    }, 2500);
    return brokers.length;
  }

  async function host() {
    saveName();
    setStatus('Creating room…');
    let peerless = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeCode();
      try {
        net.peer = await openPeer(PREFIX + code);
        net.code = code;
        break;
      } catch (err) {
        if (err && err.type !== 'unavailable-id') {
          peerless = true; // matchmaking unreachable: run the room on the relay alone
          break;
        }
      }
    }
    if (!net.peer && !peerless) {
      setStatus('Could not create a room. Try again.', true);
      return;
    }
    if (!net.code) net.code = makeCode();
    net.isHost = true;
    net.myId = 'host';
    net.players = [{ id: 'host', name: myName(), character: getCharacter() }];
    if (net.peer) {
      net.peer.on('connection', acceptConn);
      net.peer.on('disconnected', () => net.peer && !net.peer.destroyed && net.peer.reconnect());
      startHostRelays(net.code).catch(() => {});
    } else {
      const n = await startHostRelays(net.code).catch(() => 0);
      if (!n) {
        leave(false);
        setStatus('Could not reach the matchmaking service. Check your connection and try again.', true);
        return;
      }
    }
    setStatus('');
    show('lobby');
    pushLobby();
  }

  function dropPlayer(id) {
    if (!net.conns.has(id) && !net.players.some((p) => p.id === id)) return;
    net.conns.delete(id);
    net.players = net.players.filter((p) => p.id !== id);
    pushLobby();
  }

  function hostOnData(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      if (!net.conns.has(conn.peer)) return;
      const entry = { id: conn.peer, name: String(msg.name || 'Skater').slice(0, 14), character: isCharacter(msg.character) ? msg.character : DEFAULT_CHARACTER };
      net.players = net.players.filter((p) => p.id !== conn.peer).concat(entry);
      send(conn, { t: 'welcome', id: conn.peer });
      pushLobby();
    } else if (msg.t === 'state') {
      applyState({ ...msg, id: conn.peer });
    }
  }

  function guestOnData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'welcome') {
      net.myId = msg.id;
      setStatus('');
      show('lobby');
    } else if (msg.t === 'refused') {
      leave(false);
      setStatus(msg.why, true);
    } else if (msg.t === 'lobby') {
      net.players = msg.players;
      net.track = msg.track;
      net.laps = msg.laps;
      syncRemotes();
      renderLobby();
    } else if (msg.t === 'start') {
      beginRace(msg.track, msg.laps);
    } else if (msg.t === 'states') {
      for (const s of msg.list) if (s.id !== net.myId) applyState(s);
    }
  }

  function guestOnClose() {
    const wasIn = !!net.myId;
    leave(false);
    if (wasIn) {
      setStatus('The host closed the room.', true);
      onLeave();
      show('entry');
    }
  }

  async function join() {
    saveName();
    const code = codeEl.value.trim().toUpperCase();
    if (code.length < 4) {
      setStatus('Enter the room code your friend shared.', true);
      return;
    }
    leave(false);
    setStatus('Joining…');
    const attempt = ++net.attempt;
    const stale = () => attempt !== net.attempt;
    net.code = code;
    let settled = false;
    let noDirectRoom = false;
    let relayStarted = false;

    const fail = (text) => {
      if (settled || stale()) return;
      settled = true;
      leave(false);
      setStatus(text, true);
    };
    const adopt = (conn, direct) => {
      if (settled || stale()) return false;
      settled = true;
      clearTimeout(net.joinTimer);
      net.hostConn = conn;
      conn.on('data', guestOnData);
      conn.on('close', guestOnClose);
      if (direct) {
        if (net.guestRelay) {
          net.guestRelay.close();
          net.guestRelay = null;
        }
        send(conn, { t: 'hello', name: myName(), character: getCharacter() });
      } else if (net.peer) {
        try {
          net.peer.destroy();
        } catch {
          /* ignore */
        }
        net.peer = null;
      }
      return true;
    };

    const startRelay = async () => {
      if (relayStarted || settled || stale()) return;
      relayStarted = true;
      setStatus(noDirectRoom ? 'Looking for the room…' : 'Direct link blocked on this network. Connecting through the relay…');
      let b;
      try {
        b = await connectAny(7000);
      } catch {
        fail('Could not connect to that room. Check your internet connection and try again.');
        return;
      }
      if (settled || stale()) {
        b.close();
        return;
      }
      net.guestRelay = b;
      const base = roomTopic(code);
      const rid = Math.random().toString(36).slice(2, 12);
      const conn = relayConn('host', (msg) => b.publish(`${base}/h`, { from: rid, m: msg }));
      b.subscribe(`${base}/c/${rid}`);
      b.on('message', (topic, m) => {
        if (!m || typeof m !== 'object') return;
        conn.lastSeen = performance.now();
        if (!net.hostConn && !adopt(conn, false)) return;
        if (net.hostConn !== conn) return;
        if (m.t === 'closed') conn.close();
        else conn.emit('data', m);
      });
      b.on('close', () => conn.close());
      // the broker needs a moment to register the subscription before the host answers
      setTimeout(() => !stale() && conn.send({ t: 'hello', name: myName(), character: getCharacter() }), 350);
      clearInterval(net.relayTimer);
      net.relayTimer = setInterval(() => {
        if (net.hostConn !== conn) return;
        if (performance.now() - conn.lastSeen > 15000) conn.close();
        else conn.send({ t: 'ping' });
      }, 2500);
      clearTimeout(net.joinTimer);
      net.joinTimer = setTimeout(() => {
        if (!net.hostConn) fail(noDirectRoom ? `No room with code ${code}. Check the code and try again.` : 'Could not connect to that room. The host may have left. Ask them for a new code.');
      }, 9000);
    };

    if (FORCE_RELAY) {
      startRelay();
      return;
    }
    try {
      net.peer = await openPeer(undefined, 8000);
    } catch {
      startRelay();
      return;
    }
    if (stale()) return;
    net.peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable') {
        noDirectRoom = true; // the host may still be on the relay only
      }
      startRelay();
    });
    const conn = net.peer.connect(PREFIX + code, { reliable: true });
    conn.on('open', () => adopt(conn, true));
    net.joinTimer = setTimeout(startRelay, 5000);
  }

  function leave(notify = true) {
    clearTimeout(net.joinTimer);
    clearInterval(net.relayTimer);
    if (net.isHost) {
      for (const c of net.conns.values()) if (c.relay) send(c, { t: 'closed' });
    } else if (net.hostConn && net.hostConn.relay) {
      send(net.hostConn, { t: 'bye' });
    }
    const relays = [...net.relays, ...(net.guestRelay ? [net.guestRelay] : [])];
    setTimeout(() => relays.forEach((b) => b.close()), 150);
    if (net.peer) {
      try {
        net.peer.destroy();
      } catch {
        /* already gone */
      }
    }
    Object.assign(net, { peer: null, isHost: false, code: '', myId: '', hostConn: null, players: [], racing: false, relays: [], guestRelay: null });
    net.conns.clear();
    syncRemotes();
    if (notify) onLeave();
  }

  function beginRace(track, laps) {
    net.racing = true;
    net.track = track;
    net.laps = laps;
    for (const r of remotes.values()) {
      r.seen = false;
      r.total = 0;
      r.fin = null;
    }
    local.fin = null;
    overlay.classList.add('hidden');
    const slot = Math.max(0, net.players.findIndex((p) => p.id === net.myId));
    onStart({ track, laps, slot, count: net.players.length });
  }

  /* ---------- buttons ---------- */

  $('mp-host').addEventListener('click', host);
  $('mp-join').addEventListener('click', join);
  codeEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') join();
  });
  nameEl.addEventListener('keydown', (e) => e.stopPropagation());
  codeEl.addEventListener('keyup', (e) => e.stopPropagation());
  nameEl.addEventListener('keyup', (e) => e.stopPropagation());
  $('mp-close').addEventListener('click', () => overlay.classList.add('hidden'));
  $('mp-leave').addEventListener('click', () => {
    leave();
    setStatus('');
    show('entry');
  });
  $('mp-copy').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?room=${net.code}`;
    try {
      await navigator.clipboard.writeText(url);
      $('mp-copy').textContent = 'Link copied';
    } catch {
      $('mp-copy').textContent = url;
    }
    setTimeout(() => ($('mp-copy').textContent = 'Copy invite link'), 2500);
  });
  document.querySelectorAll('.mp-track').forEach((b) =>
    b.addEventListener('click', () => {
      if (!net.isHost) return;
      net.track = b.dataset.track;
      pushLobby();
    })
  );
  document.querySelectorAll('.mp-laps').forEach((b) =>
    b.addEventListener('click', () => {
      if (!net.isHost) return;
      net.laps = Number(b.dataset.laps);
      pushLobby();
    })
  );
  $('mp-start').addEventListener('click', () => {
    if (!net.isHost) return;
    broadcast({ t: 'start', track: net.track, laps: net.laps });
    beginRace(net.track, net.laps);
  });

  const invited = new URLSearchParams(location.search).get('room');
  if (invited) codeEl.value = invited.toUpperCase().slice(0, 6);

  return {
    get inRoom() {
      return !!net.myId;
    },
    get racing() {
      return net.racing;
    },
    get count() {
      return net.players.length;
    },
    invited: !!invited,
    open() {
      setStatus('');
      show(net.myId ? 'lobby' : 'entry');
      if (net.myId) renderLobby();
    },
    /** Back to the lobby after a race; the room stays open for another go. */
    showLobby() {
      net.racing = false;
      for (const r of remotes.values()) {
        r.mesh.root.visible = false;
        r.tag.style.display = 'none';
      }
      // refresh our own entry in case the skater was changed between races
      const me = net.players.find((p) => p.id === net.myId);
      if (me && me.character !== getCharacter()) {
        me.character = getCharacter();
        if (net.isHost) pushLobby();
        else send(net.hostConn, { t: 'hello', name: myName(), character: getCharacter() });
      }
      show('lobby');
      renderLobby();
    },
    hide() {
      overlay.classList.add('hidden');
    },
    leave,
    /** Called every frame while racing with the local skater's state. */
    setLocal(s) {
      Object.assign(local, s);
    },
    /** Standings rows for everyone else in the race. */
    rows() {
      return [...remotes.values()].map((r) => ({ name: r.name, total: r.total, done: r.fin, me: false }));
    },
    update(dt, camera, showTags) {
      if (!net.myId) return;
      if (net.racing) {
        net.sendTimer -= dt;
        if (net.sendTimer <= 0) {
          net.sendTimer = 1 / SEND_HZ;
          const mine = { t: 'state', x: +local.x.toFixed(2), y: +local.y.toFixed(2), z: +local.z.toFixed(2), h: +local.h.toFixed(3), total: +local.total.toFixed(1), fin: local.fin };
          if (net.isHost) {
            const list = [{ ...mine, id: 'host' }];
            for (const [id, r] of remotes) if (r.seen) list.push({ id, x: r.target.x, y: r.target.y, z: r.target.z, h: r.th, total: r.total, fin: r.fin });
            broadcast({ t: 'states', list });
          } else {
            send(net.hostConn, mine);
          }
        }
      }
      const k = Math.min(1, dt * 12);
      for (const r of remotes.values()) {
        const visible = net.racing && r.seen;
        r.mesh.root.visible = visible;
        if (!visible) {
          r.tag.style.display = 'none';
          continue;
        }
        r.pos.lerp(r.target, k);
        r.h += Math.atan2(Math.sin(r.th - r.h), Math.cos(r.th - r.h)) * k;
        r.mesh.root.position.copy(r.pos);
        r.mesh.root.rotation.y = r.h;
        if (showTags) {
          projVec.set(r.pos.x, r.pos.y + 2.4, r.pos.z).project(camera);
          if (projVec.z < 1) {
            r.tag.style.display = 'block';
            r.tag.style.left = `${(projVec.x * 0.5 + 0.5) * view.w}px`;
            r.tag.style.top = `${(-projVec.y * 0.5 + 0.5) * view.h}px`;
          } else {
            r.tag.style.display = 'none';
          }
        }
      }
    },
  };
}
