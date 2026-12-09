import * as THREE from 'three';
import { view } from './viewport.js';
import { TRACKS } from './race.js';
import { applyThumb, displayName, isCharacter, DEFAULT_CHARACTER } from './characters.js';

export const MAX_PLAYERS = 7;
const PREFIX = 'pixelplaza-skate-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)
const SEND_HZ = 15;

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

  async function openPeer(id) {
    const { Peer } = await import('peerjs');
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id) : new Peer();
      const timer = setTimeout(() => reject(new Error('timeout')), 15000);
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

  function saveName() {
    try {
      localStorage.setItem('pixelplaza.name', myName());
    } catch {
      /* not saved in private mode */
    }
  }

  async function host() {
    saveName();
    setStatus('Creating room…');
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeCode();
      try {
        net.peer = await openPeer(PREFIX + code);
        net.code = code;
        break;
      } catch (err) {
        if (err && err.type !== 'unavailable-id') {
          setStatus('Could not reach the matchmaking service. Check your connection and try again.', true);
          return;
        }
      }
    }
    if (!net.peer) {
      setStatus('Could not create a room. Try again.', true);
      return;
    }
    net.isHost = true;
    net.myId = 'host';
    net.players = [{ id: 'host', name: myName(), character: getCharacter() }];
    net.peer.on('connection', (conn) => {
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
    });
    net.peer.on('disconnected', () => net.peer && !net.peer.destroyed && net.peer.reconnect());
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

  async function join() {
    saveName();
    const code = codeEl.value.trim().toUpperCase();
    if (code.length < 4) {
      setStatus('Enter the room code your friend shared.', true);
      return;
    }
    setStatus('Joining…');
    try {
      net.peer = await openPeer();
    } catch {
      setStatus('Could not reach the matchmaking service. Check your connection and try again.', true);
      return;
    }
    net.peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable') {
        leave(false);
        setStatus(`No room with code ${code}. Check the code and try again.`, true);
      }
    });
    const conn = net.peer.connect(PREFIX + code, { reliable: true });
    net.hostConn = conn;
    net.code = code;
    const timer = setTimeout(() => {
      if (!conn.open) {
        leave(false);
        setStatus('Could not connect to that room. The host may have left, or a network is blocking direct connections.', true);
      }
    }, 14000);
    conn.on('open', () => {
      clearTimeout(timer);
      send(conn, { t: 'hello', name: myName(), character: getCharacter() });
    });
    conn.on('data', (msg) => {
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
    });
    conn.on('close', () => {
      const wasIn = !!net.myId;
      leave(false);
      if (wasIn) {
        setStatus('The host closed the room.', true);
        onLeave();
        show('entry');
      }
    });
  }

  function leave(notify = true) {
    if (net.peer) {
      try {
        net.peer.destroy();
      } catch {
        /* already gone */
      }
    }
    Object.assign(net, { peer: null, isHost: false, code: '', myId: '', hostConn: null, players: [], racing: false });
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
