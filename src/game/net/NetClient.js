// NetClient — thin JSON-over-websocket client for the co-op server.
// No auto-reconnect: the game falls back to offline mode when connect() fails.

const MOVE_SEND_INTERVAL_MS = 1000 / 12; // ~12Hz outgoing moves
const CONNECT_TIMEOUT_MS = 3000;

export class NetClient {
  constructor() {
    this.id = null;
    this.connected = false;
    this.ws = null;
    this._handlers = new Map(); // event -> Set<cb>
    this._lastMoveSent = 0;
    this._pendingMove = null;
  }

  on(event, cb) {
    if (!this._handlers.has(event)) this._handlers.set(event, new Set());
    this._handlers.get(event).add(cb);
  }

  _emit(event, data) {
    const cbs = this._handlers.get(event);
    if (!cbs) return;
    for (const cb of cbs) {
      try {
        cb(data);
      } catch (err) {
        console.error(`[net] handler error for '${event}':`, err);
      }
    }
  }

  // Resolves with { id, players, mobs } on welcome; rejects on error/timeout.
  connect(url, joinInfo) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { this.ws?.close(); } catch { /* ignore */ }
        reject(new Error('connection timed out'));
      }, CONNECT_TIMEOUT_MS);

      let ws;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        clearTimeout(timeout);
        reject(err);
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        this._send({ t: 'join', name: joinInfo.name, cls: joinInfo.cls });
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        // Mirror of the server's parse guard: a malformed/hostile peer (or a
        // future non-strict server) could send null, an array, or a bare
        // primitive — all valid JSON but not a dispatchable message.
        if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.t !== 'string') return;
        if (!settled) {
          if (msg.t === 'welcome') {
            settled = true;
            clearTimeout(timeout);
            this.id = msg.id;
            this.connected = true;
            resolve({ id: msg.id, players: msg.players, mobs: msg.mobs });
            return;
          }
          if (msg.t === 'error') {
            settled = true;
            clearTimeout(timeout);
            reject(new Error(msg.text || 'server error'));
            return;
          }
        }
        this._dispatch(msg);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error('websocket error'));
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.id = null;
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error('connection closed'));
          return;
        }
        this._emit('close');
      };
    });
  }

  _dispatch(msg) {
    switch (msg.t) {
      case 'join': this._emit('join', msg.player); break;
      case 'leave': this._emit('leave', msg.id); break;
      case 'move':
        this._emit('move', { id: msg.id, pos: msg.pos, ry: msg.ry, moving: msg.moving, speed: msg.speed });
        break;
      case 'chat': this._emit('chat', { from: msg.from, text: msg.text, channel: msg.channel }); break;
      case 'sys': this._emit('sys', msg.text); break;
      case 'cast': this._emit('cast', { id: msg.id, spellId: msg.spellId }); break;
      case 'swing': this._emit('swing', msg.id); break;
      case 'mob':
        this._emit('mob', { id: msg.id, hp: msg.hp, maxHp: msg.maxHp, dead: msg.dead, respawnIn: msg.respawnIn });
        break;
      case 'players': this._emit('players', msg.count); break;
      default: break;
    }
  }

  _send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  sendMove(pos, ry, moving, speed) {
    if (!this.connected) return;
    const now = performance.now();
    this._pendingMove = [pos, ry, moving, speed];
    if (now - this._lastMoveSent < MOVE_SEND_INTERVAL_MS) return;
    this._lastMoveSent = now;
    const [p, r, m, s] = this._pendingMove;
    this._send({ t: 'move', pos: p, ry: r, moving: m, speed: s });
  }

  sendChat(text) {
    this._send({ t: 'chat', text: String(text) });
  }

  sendCast(spellId, targetId) {
    this._send({ t: 'cast', spellId, targetId });
  }

  sendSwing() {
    this._send({ t: 'swing' });
  }

  sendHit(mobId, dmg) {
    this._send({ t: 'hit', mobId, dmg });
  }

  sendLoot(mobId) {
    this._send({ t: 'loot', mobId });
  }

  disconnect() {
    this.connected = false;
    this.id = null;
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
    this._handlers.clear();
  }
}
