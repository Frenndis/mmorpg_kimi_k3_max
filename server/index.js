// Multiplayer server — authoritative for player roster, chat relay, and mob
// HP/respawn only. Everything else (positions, AI) is client-simulated and
// relayed verbatim. Simple co-op trust model.

import { WebSocketServer } from 'ws';
import { MOBS, SPAWN_AREAS } from '../src/game/data/mobs.js';

const PORT = Number(process.env.PORT) || 8791;
const MOVE_BROADCAST_INTERVAL_MS = 1000 / 15; // ~15Hz per-player move relay
const HEARTBEAT_INTERVAL_MS = 30_000;
const CHAT_MAX_LEN = 200;
const DEFAULT_RESPAWN_SEC = 30;

// ---------------------------------------------------------------------------
// Mob state: build mobId -> state map for ALL spawn ids at startup.
// mobId = `${areaIndex}_${i}` for i in 0..area.count-1
// ---------------------------------------------------------------------------
const mobs = new Map();

SPAWN_AREAS.forEach((area, areaIndex) => {
  const template = MOBS[area.mob];
  if (!template) return;
  for (let i = 0; i < area.count; i++) {
    const mobId = `${areaIndex}_${i}`;
    mobs.set(mobId, {
      template,
      hp: template.hp,
      maxHp: template.hp,
      dead: false,
      respawnAt: 0,
    });
  }
});

function mobSnapshot() {
  const out = {};
  for (const [id, m] of mobs) out[id] = { hp: m.hp, maxHp: m.maxHp, dead: m.dead };
  return out;
}

function broadcastMob(mobId) {
  const m = mobs.get(mobId);
  if (!m) return;
  const msg = { t: 'mob', id: mobId, hp: m.hp, maxHp: m.maxHp, dead: m.dead };
  if (m.dead) msg.respawnIn = Math.max(0, (m.respawnAt - Date.now()) / 1000);
  broadcast(msg);
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------
const players = new Map(); // ws -> { id, name, cls, pos, ry, moving, speed, lastMoveSent }
let nextId = 1;

// ---------------------------------------------------------------------------
// ws helpers
// ---------------------------------------------------------------------------
const wss = new WebSocketServer({ port: PORT });

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(msg, exceptWs = null) {
  const data = JSON.stringify(msg);
  for (const ws of players.keys()) {
    if (ws !== exceptWs && ws.readyState === ws.OPEN) ws.send(data);
  }
}

wss.on('connection', (ws, req) => {
  console.log(`[server] connection from ${req.socket.remoteAddress}`);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    try {
      handleMessage(ws, msg);
    } catch (err) {
      console.error('[server] handleMessage error:', err);
    }
  });

  ws.on('close', () => {
    const p = players.get(ws);
    if (!p) return;
    players.delete(ws);
    broadcast({ t: 'leave', id: p.id });
    broadcast({ t: 'players', count: players.size });
    broadcast({ t: 'sys', text: `${p.name} has left the game.` });
    console.log(`[server] ${p.name} (#${p.id}) disconnected (${players.size} online)`);
  });

  ws.on('error', (err) => {
    console.error('[server] ws error:', err.message);
  });
});

function handleMessage(ws, msg) {
  const p = players.get(ws);

  if (msg.t === 'join') {
    if (p) return; // already joined
    const id = String(nextId++);
    const player = {
      id,
      name: String(msg.name || 'Adventurer').slice(0, 24),
      cls: ['warrior', 'mage', 'priest'].includes(msg.cls) ? msg.cls : 'warrior',
      pos: [0, 0, 10],
      ry: 0,
      moving: false,
      speed: 0,
      lastMoveSent: 0,
    };
    players.set(ws, player);
    send(ws, {
      t: 'welcome',
      id,
      players: [...players.values()]
        .filter((other) => other.id !== id)
        .map(({ id: pid, name, cls, pos, ry, moving, speed }) => ({ id: pid, name, cls, pos, ry, moving, speed })),
      mobs: mobSnapshot(),
    });
    broadcast({ t: 'join', player: { id, name: player.name, cls: player.cls, pos: player.pos, ry: player.ry } }, ws);
    broadcast({ t: 'players', count: players.size });
    broadcast({ t: 'sys', text: `${player.name} has joined the game.` });
    console.log(`[server] ${player.name} (#${id}) joined (${players.size} online)`);
    return;
  }

  if (!p) return; // must join first

  switch (msg.t) {
    case 'move': {
      if (!Array.isArray(msg.pos) || msg.pos.length !== 3) return;
      p.pos = msg.pos.map(Number);
      p.ry = Number(msg.ry) || 0;
      p.moving = !!msg.moving;
      p.speed = Number(msg.speed) || 0;
      const now = Date.now();
      if (now - p.lastMoveSent >= MOVE_BROADCAST_INTERVAL_MS) {
        p.lastMoveSent = now;
        broadcast({ t: 'move', id: p.id, pos: p.pos, ry: p.ry, moving: p.moving, speed: p.speed }, ws);
      }
      break;
    }

    case 'chat': {
      const text = String(msg.text ?? '').slice(0, CHAT_MAX_LEN).trim();
      if (!text) return;
      // Sender renders their own message locally; don't echo it back.
      broadcast({ t: 'chat', from: p.name, text, channel: 'say' }, ws);
      break;
    }

    case 'cast': {
      broadcast({ t: 'cast', id: p.id, spellId: String(msg.spellId ?? '') }, ws);
      break;
    }

    case 'swing': {
      broadcast({ t: 'swing', id: p.id }, ws);
      break;
    }

    case 'hit': {
      const m = mobs.get(msg.mobId);
      if (!m || m.dead) return;
      const dmg = Math.max(0, Math.min(Number(msg.dmg) || 0, m.hp));
      if (dmg <= 0) return;
      m.hp -= dmg;
      if (m.hp <= 0) {
        m.hp = 0;
        m.dead = true;
        const respawnSec = m.template.respawn ?? areaRespawn(msg.mobId) ?? DEFAULT_RESPAWN_SEC;
        m.respawnAt = Date.now() + respawnSec * 1000;
      }
      broadcastMob(msg.mobId);
      break;
    }

    case 'loot': {
      const m = mobs.get(msg.mobId);
      if (m) broadcast({ t: 'sys', text: `${p.name} loots ${m.template.name}.` });
      break;
    }
  }
}

// area respawn for a mobId (template.respawn already handled; this is area.respawn)
function areaRespawn(mobId) {
  const areaIndex = Number(String(mobId).split('_')[0]);
  const area = SPAWN_AREAS[areaIndex];
  return area?.respawn;
}

// ---------------------------------------------------------------------------
// Respawn timer: 1s sweep
// ---------------------------------------------------------------------------
setInterval(() => {
  const now = Date.now();
  for (const [mobId, m] of mobs) {
    if (!m.dead || now < m.respawnAt) continue;
    m.dead = false;
    m.hp = m.maxHp;
    m.respawnAt = 0;
    broadcastMob(mobId);
    if (m.template.elite) {
      broadcast({ t: 'sys', text: `${m.template.name} has respawned!` });
    }
  }
}, 1000);

// ---------------------------------------------------------------------------
// Heartbeat
// ---------------------------------------------------------------------------
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

wss.on('close', () => clearInterval(heartbeat));

console.log(`[server] listening on ws://0.0.0.0:${PORT} (${mobs.size} mobs tracked)`);
