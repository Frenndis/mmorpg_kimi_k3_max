// Game orchestrator: owns the sim, wires net + store + UI intents.

import * as THREE from 'three';
import { Engine } from './engine/Engine.js';
import { Input } from './engine/Input.js';
import { CameraRig, MOUSE_YAW } from './engine/CameraRig.js';
import { World } from './world/World.js';
import { Player } from './entities/Player.js';
import { Mob } from './entities/Mob.js';
import { NPC } from './entities/NPC.js';
import { Pet } from './entities/Pet.js';
import { RemotePlayer } from './entities/RemotePlayer.js';
import { FloatingText } from './systems/FloatingText.js';
import { SpellFX } from './systems/SpellFX.js';
import { audio } from './audio/AudioEngine.js';
import { MOBS, SPAWN_AREAS } from './data/mobs.js';
import { NPCS, QUESTS, questsForNpc, isQuestComplete, freshQuestState } from './data/quests.js';
import { SPELLS, TALENTS, xpToNext, spellsKnownAt } from './data/classes.js';
import { ITEM_TEMPLATES, makeItem } from './data/items.js';
import { generateSpawnAnchors } from './data/spawnPositions.js';
import { LEGACY_SAVE_KEYS, SAVE_KEY, migrateSave } from './save/migrateSave.js';
import { useStore } from '../state/store.js';

const INTERACT_RANGE = 4;
const DEPEN_PASSES = 3;   // depenetration sweeps per move (a corner needs more than one)
const WS_URL = `ws://${location.hostname}:8791`;
const RELLA_RESPAWN = [NPCS.captainRella.pos[0], NPCS.captainRella.pos[2]];
const ZONE_NAMES = {
  town: 'Dawnshire Abbey',
  dawnmeadow: 'Dawnmeadow',
  vale: 'Dawnreach Plateau',
  mistwood: 'Mistwood',
  amberstep: 'Amberstep Highlands',
  gloamfen: 'Gloamfen',
  sunscar: 'Sunscar Expanse',
  crownspire: 'Crownspire',
  descent: 'The Descent',
  emberwild: 'The Emberwild',
};

function isRellaRespawn(point) {
  return Array.isArray(point) && Math.hypot(point[0] - RELLA_RESPAWN[0], point[1] - RELLA_RESPAWN[1]) < 1;
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = new Engine(canvas);
    this.input = new Input(canvas);
    this.cameraRig = new CameraRig(this.engine.camera);
    this.audio = audio;
    this.mobTemplates = MOBS;
    this.mobs = new Map();
    this.npcs = new Map();
    this.remotePlayers = new Map();
    this.target = null; // Mob | RemotePlayer | NPC | null
    this.autoAttack = false;
    this.questState = {}; // qid -> { status: 'active'|'completed', progress: [] }
    this.net = null;
    this.pet = null;    // local-only companion; never synced to peers
    this._lastSync = 0;
    this._lastMoveSend = 0;
    this._zone = null;
    this._raycaster = new THREE.Raycaster();
    this._started = false;
    this.respawnPoint = [0, 10]; // abbey courtyard; Rella's Camp rebinds it
    this._toastLog = new Map(); // text -> last-shown performance.now(), for toastOnce dedupe
    this._nextQuestPingId = 1;
  }

  get player() { return this._player; }
  get targetEntity() { return this.target && !this.target.dead ? this.target : (this.target?.dead ? this.target : null); }

  async start(name, cls, save = null) {
    this.world = new World(this.engine.scene);
    this.spawnForbiddenPoints = Object.values(NPCS).map((npc) => ({
      x: npc.pos[0], z: npc.pos[2], r: 2.5,
    }));
    this.floatingText = new FloatingText(this.engine.scene, this.engine.camera);
    this.spellFX = new SpellFX(this.engine.scene);
    this._player = new Player(this, name, cls);
    // A class can reference a companion template through its data definition.
    if (this._player.classDef.pet) this.pet = new Pet(this, this._player);

    // Spawn mobs.
    SPAWN_AREAS.forEach((area, areaIndex) => {
      const anchors = generateSpawnAnchors(area, areaIndex, ({ x, z }) => (
        this.world.zoneAt({ x, z }) === area.zone
        && this.world.isMobSpawnClear(x, z, 0.75, {
          avoidRoutes: area.avoidRoutes !== false,
          forbiddenPoints: this.spawnForbiddenPoints,
        })
      ));
      anchors.forEach(({ x, z }, i) => {
        const pos = new THREE.Vector3(x, 0, z);
        this.mobs.set(`${areaIndex}_${i}`, new Mob(this, area, areaIndex, i, pos));
      });
    });

    // NPCs.
    for (const def of Object.values(NPCS)) {
      this.npcs.set(def.id, new NPC(this, def));
    }

    // Input wiring.
    this.input.onAction = (slot) => this.castSlot(slot);
    this.input.onTab = () => this.tabTarget();
    this.input.onClick = (x, y) => this.clickTarget(x, y);
    this.input.onKey = (code, e) => this.handleKey(code, e);
    this.input.onRightClick = (x, y) => this.rightClickTarget(x, y);

    // Net (best-effort; offline fallback).
    await this.connectNet(name, cls);

    // Restore saved character.
    if (save && save.cls === cls) {
      this.applySave(save);
      this.addChat({ from: null, text: `Welcome back, ${name}. Your journey continues.`, channel: 'sys' });
    }

    // Auto-save every 10s + on page unload.
    this._saveTimer = setInterval(() => this.save(), 10000);
    this._saveOnUnload = () => this.save();
    window.addEventListener('beforeunload', this._saveOnUnload);

    // Initial store sync.
    this.syncStore(true);
    useStore.setState({ phase: 'playing', quests: { ...this.questState } });
    this.updateNpcMarkers();
    this._started = true;
    this.engine.start();
    this.engine.onUpdate((dt, t) => this.update(dt, t));
    this.audio.resume();
    this.audio.setZone('town');
    this.addChat({ from: null, text: `Welcome to Emberfall, ${name}. Type /help for commands.`, channel: 'sys' });
    this.addChat({ from: null, text: this.net?.connected ? 'Connected to the realm.' : 'Realm offline — playing solo.', channel: 'sys' });
  }

  async connectNet(name, cls) {
    try {
      const { NetClient } = await import('./net/NetClient.js');
      const net = new NetClient();
      const welcome = await net.connect(WS_URL, { name, cls });
      this.net = net;
      useStore.setState({ connected: true, playerCount: welcome.players.length + 1 });
      for (const p of welcome.players) this.remotePlayers.set(p.id, new RemotePlayer(this, p));
      // Apply authoritative mob states.
      for (const [mobId, st] of Object.entries(welcome.mobs || {})) {
        const mob = this.mobs.get(mobId);
        if (mob) mob.applyServerState(st.hp, st.maxHp, st.dead, st.respawnIn);
      }
      net.on('join', (player) => {
        this.remotePlayers.set(player.id, new RemotePlayer(this, player));
        this.addChat({ from: null, text: `${player.name} has joined the realm.`, channel: 'sys' });
      });
      net.on('leave', (id) => {
        const rp = this.remotePlayers.get(id);
        if (rp) { this.addChat({ from: null, text: `${rp.name} has left the realm.`, channel: 'sys' }); rp.dispose(); this.remotePlayers.delete(id); }
        if (this.target === rp) this.setTarget(null);
      });
      net.on('move', (m) => this.remotePlayers.get(m.id)?.onMove(m.pos, m.ry, m.moving, m.speed));
      net.on('chat', (m) => this.addChat({ from: m.from, text: m.text, channel: 'say' }));
      net.on('sys', (text) => this.addChat({ from: null, text, channel: 'sys' }));
      net.on('players', (count) => useStore.setState({ playerCount: count }));
      net.on('cast', (m) => this.remotePlayers.get(m.id)?.onCast());
      net.on('swing', (id) => this.remotePlayers.get(id)?.onSwing());
      net.on('mob', (m) => {
        const mob = this.mobs.get(m.id);
        if (mob) mob.applyServerState(m.hp, m.maxHp, m.dead, m.respawnIn);
      });
      net.on('close', () => {
        this.net = null;
        useStore.setState({ connected: false, playerCount: 1 });
        if (this.target && !this.mobs.has(this.target.id) && !this.npcs.has(this.target.id)) this.setTarget(null);
        for (const rp of this.remotePlayers.values()) rp.dispose();
        this.remotePlayers.clear();
        this.addChat({ from: null, text: 'Disconnected from the realm. Playing solo.', channel: 'sys' });
      });
    } catch {
      this.net = null;
      useStore.setState({ connected: false });
    }
  }

  // ---------- targeting ----------
  setTarget(entity) {
    const changed = entity !== this.target;
    this.target = entity;
    // Selection is never an attack order. This also makes an LMB selection of
    // another enemy stop an existing attack before the new target is displayed.
    this.stopAutoAttack();
    if (changed || !entity) this.clearLockOn();
    this.syncTarget();
    if (entity) this.audio.play('click');
  }

  isLiveHostileTarget(entity = this.target) {
    return !!entity && !!entity.hostile && !entity.dead;
  }

  startAutoAttack() {
    if (!this.isLiveHostileTarget()) {
      this.autoAttack = false;
      return false;
    }
    if (!this.player.autoAttackWeapon()) {
      this.autoAttack = false;
      return false;
    }
    this.autoAttack = true;
    return true;
  }

  stopAutoAttack() {
    this.autoAttack = false;
  }

  toggleLockOn() {
    if (this.cameraRig.lockOnActive) {
      this.clearLockOn();
      return false;
    }
    if (!this.isLiveHostileTarget()) {
      this.toastOnce('Lock-on requires a live hostile target.', 'error');
      return false;
    }
    this.cameraRig.enableLockOn(this.target);
    useStore.setState({ lockOn: true });
    return true;
  }

  clearLockOn() {
    this.cameraRig.clearLockOn();
    useStore.setState({ lockOn: false });
  }

  tabTarget() {
    const inRange = [...this.mobs.values()]
      .filter((m) => !m.dead && m.pos.distanceTo(this.player.pos) < 40);
    if (!inRange.length) { this.setTarget(null); return; }
    // Prefer mobs in the player's front cone (classic Tab behavior),
    // then by distance.
    const fwd = { x: Math.sin(this.player.group.rotation.y), z: Math.cos(this.player.group.rotation.y) };
    const facing = inRange.filter((m) => {
      const dx = m.pos.x - this.player.pos.x, dz = m.pos.z - this.player.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return (dx / d) * fwd.x + (dz / d) * fwd.z > 0.2;
    });
    const candidates = (facing.length ? facing : inRange)
      .sort((a, b) => a.pos.distanceTo(this.player.pos) - b.pos.distanceTo(this.player.pos));
    const idx = candidates.indexOf(this.target);
    this.setTarget(candidates[(idx + 1) % candidates.length]);
  }

  // Raycast the entity under the cursor: { kind: 'mob'|'npc'|'player', entity } | null.
  // Never returns a hit whose entity has already been removed (e.g. a remote
  // player dropped on 'leave' whose mesh is still in the scene this frame).
  pickEntity(ndcX, ndcY) {
    this._raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.engine.camera);
    const groups = [
      ...[...this.mobs.values()].map((m) => m.group),
      ...[...this.npcs.values()].map((n) => n.group),
      ...[...this.remotePlayers.values()].map((r) => r.group),
    ];
    const hits = this._raycaster.intersectObjects(groups, true);
    for (const hit of hits) {
      let obj = hit.object;
      while (obj && !obj.userData.mobId && !obj.userData.npcId && !obj.userData.playerId) obj = obj.parent;
      if (!obj) continue;
      if (obj.userData.mobId) {
        const mob = this.mobs.get(obj.userData.mobId);
        if (mob) return { kind: 'mob', entity: mob };
      } else if (obj.userData.npcId) {
        const npc = this.npcs.get(obj.userData.npcId);
        if (npc) return { kind: 'npc', entity: npc };
      } else if (obj.userData.playerId) {
        const rp = this.remotePlayers.get(obj.userData.playerId);
        if (rp) return { kind: 'player', entity: rp };
      }
    }
    return null;
  }

  clickTarget(ndcX, ndcY) {
    const hit = this.pickEntity(ndcX, ndcY);
    // Missing the world keeps the current target (Escape clears it).
    if (!hit) return;
    if (hit.kind === 'mob') {
      if (hit.entity.dead) { this.tryLoot(hit.entity); return; }
      this.setTarget(hit.entity);
      return;
    }
    if (hit.kind === 'npc') { this.interactNpc(hit.entity.id); return; }
    if (hit.kind === 'player') this.setTarget(hit.entity);
  }

  // WoW-classic right click: enemy -> target + auto-attack, corpse -> loot,
  // NPC -> interact, player -> target.
  rightClickTarget(ndcX, ndcY) {
    const hit = this.pickEntity(ndcX, ndcY);
    if (!hit) return; // empty space: just camera steering
    if (hit.kind === 'mob') {
      if (hit.entity.dead) { this.tryLoot(hit.entity); return; }
      this.setTarget(hit.entity);
      this.startAutoAttack();
      return;
    }
    if (hit.kind === 'npc') { this.interactNpc(hit.entity.id); return; }
    if (hit.kind === 'player') this.setTarget(hit.entity);
  }

  handleKey(code) {
    const s = useStore.getState();
    const map = { KeyB: 'bags', KeyC: 'character', KeyL: 'quests', KeyN: 'talents', KeyH: 'help', KeyM: 'map' };
    if (map[code]) s.toggleWindow(map[code]);
    if (code === 'KeyG') this.interactNearest();
    if (code === 'KeyF') {
      if (this.autoAttack) this.stopAutoAttack();
      else this.startAutoAttack();
    }
    if (code === 'Numpad5') this.toggleLockOn();
    if (code === 'Escape') {
      if (this.cameraRig.lockOnActive) this.clearLockOn();
      if (s.loot) useStore.setState({ loot: null });
      else if (s.vendor) useStore.setState({ vendor: null });
      else if (s.dialog) useStore.setState({ dialog: null });
      else if (Object.values(s.windows).some(Boolean)) {
        useStore.setState({ windows: { bags: false, character: false, quests: false, talents: false, help: false, map: false } });
      } else this.setTarget(null);
    }
  }

  // ---------- collision ----------
  collides(x, z, r, fromX, fromZ) {
    return !this.world.isWalkable(x, z, r, fromX, fromZ);
  }

  // Push a point out of every obstacle it overlaps, onto the exact contact
  // ring. This is what makes movement SLIDE: the step lands wherever it lands
  // and the radial correction eats only the component that went into the
  // circle, instead of an axis test cancelling the whole move against a tree.
  // Mutates the passed {x, z} — no allocation, called every frame.
  depenetrate(p, radius) {
    for (let pass = 0; pass < DEPEN_PASSES; pass++) {
      let touched = false;
      for (const o of this.world.obstacles) {
        const dx = p.x - o.x, dz = p.z - o.z;
        const rr = o.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        touched = true;
        // Dead centre has no normal to push along — pick an axis and move on.
        if (d2 < 1e-8) { p.x = o.x + rr; continue; }
        const d = Math.sqrt(d2);
        p.x = o.x + (dx / d) * rr;
        p.z = o.z + (dz / d) * rr;
      }
      if (!touched) break; // settled early — most frames touch nothing at all
    }
  }

  // ---------- interaction ----------
  interactNearest() {
    let best = null, bestD = INTERACT_RANGE;
    for (const npc of this.npcs.values()) {
      const d = npc.pos.distanceTo(this.player.pos);
      if (d < bestD) { best = npc; bestD = d; }
    }
    if (best) { this.interactNpc(best.id); return; }
    // Else loot nearest corpse.
    for (const mob of this.mobs.values()) {
      if (mob.dead && mob.lootItems && mob.pos.distanceTo(this.player.pos) < INTERACT_RANGE) {
        this.tryLoot(mob);
        return;
      }
    }
  }

  interactNpc(npcId) {
    const npc = this.npcs.get(npcId);
    if (!npc) return;
    if (npc.pos.distanceTo(this.player.pos) > INTERACT_RANGE + 2) {
      this.toastOnce('Too far away.', 'error');
      return;
    }
    // Face each other.
    npc.group.rotation.y = Math.atan2(this.player.pos.x - npc.pos.x, this.player.pos.z - npc.pos.z);
    this.player.group.rotation.y = Math.atan2(npc.pos.x - this.player.pos.x, npc.pos.z - this.player.pos.z);

    const role = npc.def.role;
    if (role === 'vendor') {
      useStore.setState({ vendor: { npcId, name: npc.name } });
      this.audio.play('click');
      return;
    }
    if (role === 'innkeeper') {
      this.addChat({ from: npc.name, text: 'Rest here as long as you like, dear. The vale is safer when you\'re about.', channel: 'say' });
      this.audio.play('click');
      return;
    }
    if (role === 'trainer') {
      this.addChat({ from: npc.name, text: 'New techniques come with experience. Keep training — your spells grow as you do.', channel: 'say' });
      this.audio.play('click');
      return;
    }
    // Quest NPC.
    // Talk objectives: talking to this NPC may progress a quest (e.g. longRoadDown).
    this.progressTalk(npcId);
    this.refreshDialog(npcId);
    this.audio.play('click');
  }

  // Recompute the open dialog's offers from live quest state.
  refreshDialog(npcId) {
    const s = useStore.getState();
    const id = npcId || s.dialog?.npcId;
    if (!id) return;
    const npc = this.npcs.get(id);
    if (!npc) return;
    const offers = questsForNpc(id, this.questState, this.player.level);
    useStore.setState({
      dialog: {
        npcId: id, name: npc.name,
        offers: offers.map((o) => ({ qid: o.quest.id, phase: o.phase })),
        greeting: this.greetingFor(id),
      },
    });
  }

  greetingFor(npcId) {
    return {
      marshalDain: 'The Light keep you. Dawnshire needs able hands.',
      sisterAnna: 'Blessings upon you, child.',
      loggerMina: 'Timber doesn\'t cut itself, friend.',
      guideElowen: 'Lake and forest both carry warnings, if you know how to listen.',
      rangerThalia: 'Keep to the creek when the mist hides the pines.',
      keeperAldren: 'Every Dawnward light answers another. This one has been silent too long.',
      archivistOrin: 'These stones remember more than their makers wrote down.',
      fenwardenNara: 'Walk the raised banks. Gloamfen keeps careless boots.',
      crownCaptain: 'Crownwatch is the last light between the plateau and the wilds.',
      watcherTorvald: 'The falls on one side, the Emberwild on the other. Mind the drop.',
      captainRella: 'You made it down in one piece. Good.',
      scoutVex: 'Quiet. The keep has ears.',
      cartographerPell: 'A map drawn from the ground is only a guess with tidy edges.',
      herbalistCora: 'The fen cures nearly as readily as it poisons.',
      scoutIlyra: 'I chose high ground. The bog chose everything else.',
    }[npcId] || 'Greetings, traveler.';
  }

  // ---------- quests ----------
  acceptQuest(qid) {
    if (this.questState[qid]?.status === 'active') return;
    this.questState[qid] = freshQuestState(qid);
    const q = QUESTS[qid];
    if (q.grantsItem) this.player.addToBags(makeItem(q.grantsItem));
    // Reconcile collect objectives with items already in bags.
    for (const o of q.objectives) {
      if (o.type === 'collect') this.progressCollect(o.item);
    }
    this.audio.play('quest');
    this.addChat({ from: null, text: `Quest accepted: ${q.name}`, channel: 'quest' });
    this.refreshQuestUI();
    this.updateNpcMarkers();
    this.refreshDialog();
  }

  turnInQuest(qid, chosenItemId) {
    const q = QUESTS[qid];
    if (!q) return { ok: false, reason: 'quest_not_found' };
    const st = this.questState[qid];
    if (!st || st.status !== 'active' || !isQuestComplete(st, q)) {
      return { ok: false, reason: 'not_ready' };
    }

    const choices = q.rewards?.chooseOne || [];
    if (choices.length > 0 && !chosenItemId) return { ok: false, reason: 'reward_required' };
    if ((chosenItemId && !choices.includes(chosenItemId)) || (!choices.length && chosenItemId)) {
      return { ok: false, reason: 'invalid_reward' };
    }

    // Build the full transaction before touching bags, progression, money, or XP.
    const removalCounts = new Map();
    for (const o of q.objectives) {
      if (o.type === 'collect') removalCounts.set(o.item, (removalCounts.get(o.item) || 0) + o.count);
    }
    if (q.grantsItem) removalCounts.set(q.grantsItem, (removalCounts.get(q.grantsItem) || 0) + 1);
    const removals = [...removalCounts].map(([itemId, count]) => ({ itemId, count }));

    const rewardIds = [...(q.rewards?.items || []), ...(chosenItemId ? [chosenItemId] : [])];
    if (rewardIds.some((itemId) => !ITEM_TEMPLATES[itemId])) {
      return { ok: false, reason: 'invalid_reward' };
    }
    const rewards = rewardIds.map((itemId) => makeItem(
      itemId,
      itemId === 'healthPotion' || itemId === 'manaPotion' ? 2 : 1,
    ));
    const money = q.rewards?.money || 0;
    const xp = q.rewards?.xp || 0;
    const bagTransaction = this.player.previewBagTransaction(removals, rewards);
    if (!bagTransaction.ok) {
      if (bagTransaction.reason === 'bags_full') this.toastOnce('Bags are full', 'error');
      return bagTransaction;
    }

    this.player.bags = bagTransaction.bags;
    this.player.money += money;
    this.player.gainXp(xp);
    st.status = 'completed';
    for (const item of rewards) this.toastOnce(`Received: ${item.name}`, 'loot');
    this.audio.play('questComplete');
    this.addChat({ from: null, text: `Quest complete: ${q.name}`, channel: 'quest' });
    if (qid === 'descentAmbush') {
      this.toastOnce('The road down is clear. Rella\'s Camp is your new home away from home.', 'quest');
    }
    // Keep the dialog open but refreshed — the NPC may offer the next quest.
    this.refreshQuestUI();
    this.updateNpcMarkers();
    this.refreshDialog();
    this.syncStore(true);
    return { ok: true };
  }

  progressKill(tplId) {
    let changed = false;
    for (const [qid, st] of Object.entries(this.questState)) {
      if (st.status !== 'active') continue;
      const q = QUESTS[qid];
      q.objectives.forEach((o, i) => {
        if (o.type === 'kill' && o.mob === tplId && st.progress[i] < o.count) {
          st.progress[i]++;
          changed = true;
          this.addChat({ from: null, text: `${o.label}: ${st.progress[i]}/${o.count}`, channel: 'quest' });
          this.questPing(o.label, st.progress[i], o.count);
        }
      });
    }
    if (changed) { this.refreshQuestUI(); this.updateNpcMarkers(); }
  }

  progressCollect(itemId) {
    let changed = false;
    for (const [qid, st] of Object.entries(this.questState)) {
      if (st.status !== 'active') continue;
      const q = QUESTS[qid];
      q.objectives.forEach((o, i) => {
        if (o.type === 'collect' && o.item === itemId) {
          const have = this.player.countItem(itemId);
          const val = Math.min(have, o.count);
          if (val !== st.progress[i]) {
            const grew = val > (st.progress[i] || 0);
            st.progress[i] = val;
            changed = true;
            if (grew) this.questPing(o.label, val, o.count);
          }
        }
      });
    }
    if (changed) { this.refreshQuestUI(); this.updateNpcMarkers(); }
  }

  // Center-screen quest progress indicator ("Vale Wolf Pelt: 2/6").
  // Pings queue in the store and expire after 2.6s; concurrent objective
  // updates in one frame each get their own entry.
  questPing(label, n, total) {
    const ping = { id: this._nextQuestPingId++, text: `${label}: ${n}/${total}` };
    useStore.setState({ questPings: [...useStore.getState().questPings.slice(-2), ping] });
    setTimeout(() => {
      useStore.setState({ questPings: useStore.getState().questPings.filter((p) => p.id !== ping.id) });
    }, 2600);
  }

  // World-map markers for active quest objectives: [{x, z, label, n}].
  getQuestMarkers() {
    const out = [];
    let n = 0;
    for (const [qid, st] of Object.entries(this.questState)) {
      if (st.status !== 'active') continue;
      const q = QUESTS[qid];
      // If all objectives are done, point at the turn-in NPC.
      if (isQuestComplete(st, q)) {
        const npc = NPCS[q.turnIn || q.giver];
        if (npc) out.push({ x: npc.pos[0], z: npc.pos[2], label: `${q.name} (turn in)`, n: ++n, turnIn: true });
        continue;
      }
      q.objectives.forEach((o, i) => {
        if ((st.progress[i] || 0) >= o.count) return;
        n++;
        if (o.type === 'kill') {
          for (const a of SPAWN_AREAS.filter((a) => a.mob === o.mob)) {
            out.push({ x: a.cx, z: a.cz, label: o.label, n });
          }
        } else if (o.type === 'collect') {
          // Mark areas of mobs that drop the item.
          const mobIds = Object.values(MOBS).filter((m) => m.lootTable?.some((e) => e.item === o.item)).map((m) => m.id);
          for (const a of SPAWN_AREAS.filter((a) => mobIds.includes(a.mob))) {
            out.push({ x: a.cx, z: a.cz, label: o.label, n });
          }
        } else if (o.type === 'talk') {
          const npc = NPCS[o.npc];
          if (npc) out.push({ x: npc.pos[0], z: npc.pos[2], label: o.label, n });
        } else if (o.type === 'explore') {
          out.push({ x: o.pos[0], z: o.pos[1], label: o.label, n });
        }
      });
    }
    return out;
  }

  progressTalk(npcId) {
    let changed = false;
    for (const [qid, st] of Object.entries(this.questState)) {
      if (st.status !== 'active') continue;
      const q = QUESTS[qid];
      q.objectives.forEach((o, i) => {
        if (o.type === 'talk' && o.npc === npcId && st.progress[i] < o.count) {
          st.progress[i] = o.count;
          changed = true;
          this.addChat({ from: null, text: `${o.label}: done`, channel: 'quest' });
        }
      });
    }
    if (changed) { this.refreshQuestUI(); this.updateNpcMarkers(); }
  }

  checkExploreObjectives() {
    let changed = false;
    for (const [qid, st] of Object.entries(this.questState)) {
      if (st.status !== 'active') continue;
      const q = QUESTS[qid];
      q.objectives.forEach((o, i) => {
        if (o.type === 'explore' && st.progress[i] < o.count) {
          const dx = this.player.pos.x - o.pos[0];
          const dz = this.player.pos.z - o.pos[1];
          if (Math.hypot(dx, dz) < o.radius) {
            st.progress[i] = o.count;
            changed = true;
            this.floatingText.spawn(this.player.pos.clone().add(new THREE.Vector3(0, 2.6, 0)), o.label, 'quest');
            this.audio.play('quest');
            this.addChat({ from: null, text: `${o.label}: discovered`, channel: 'quest' });
          }
        }
      });
    }
    if (changed) { this.refreshQuestUI(); this.updateNpcMarkers(); }
  }

  refreshQuestUI() {
    useStore.setState({ quests: JSON.parse(JSON.stringify(this.questState)) });
  }

  updateNpcMarkers() {
    for (const npc of this.npcs.values()) {
      if (npc.def.role !== 'quest') { npc.setMarker(null); continue; }
      const offers = questsForNpc(npc.id, this.questState, this.player.level);
      if (offers.some((o) => o.phase === 'complete')) npc.setMarker('complete');
      else if (offers.some((o) => o.phase === 'available')) npc.setMarker('available');
      else npc.setMarker(null);
    }
  }

  // ---------- loot ----------
  onMobKilled(mob, xp) {
    this.player.gainXp(xp);
    this.progressKill(mob.tpl.id);
    if (this.target === mob) {
      this.stopAutoAttack();
      this.clearLockOn();
      this.syncTarget();
    }
  }

  onMobHp(mob) {
    if (this.target === mob) {
      if (mob.dead) {
        this.stopAutoAttack();
        this.clearLockOn();
      }
      this.syncTarget();
    }
  }

  tryLoot(mob) {
    if (!mob.dead || !mob.lootItems) return;
    if (mob.pos.distanceTo(this.player.pos) > INTERACT_RANGE) {
      this.toastOnce('Too far away.', 'error');
      return;
    }
    if (mob.lootItems.length === 0) {
      this.toastOnce('Nothing to loot.', 'error');
      mob.lootItems = null;
      return;
    }
    // WoW-style: the loot window opens under the cursor. `mouseX/mouseY` is
    // the last known cursor position, so keyboard-triggered loot (interactNearest,
    // bound to G) opens at wherever the mouse last was, same as a click.
    useStore.setState({ loot: { mobId: mob.id, items: mob.lootItems, x: this.input.mouseX, y: this.input.mouseY } });
    if (this.net?.connected) this.net.sendLoot(mob.id);
    this.audio.play('loot');
  }

  takeLoot(index) {
    const s = useStore.getState();
    if (!s.loot) return;
    const mob = this.mobs.get(s.loot.mobId);
    if (!mob || !mob.lootItems) { useStore.setState({ loot: null }); return; }
    const item = mob.lootItems[index];
    if (!item) return;
    if (!this.player.addToBags({ ...item })) {
      this.toastOnce('Bags are full.', 'error');
      return;
    }
    this.addChat({ from: null, text: `You loot: ${item.name}${item.count > 1 ? ` x${item.count}` : ''}`, channel: 'loot' });
    this.audio.play('coin');
    mob.lootItems.splice(index, 1);
    this.progressCollect(item.id);
    if (mob.lootItems.length === 0) {
      mob.lootItems = null;
      useStore.setState({ loot: null });
    } else {
      // Keep the window pinned where it opened — don't re-anchor to a
      // possibly-moved cursor just because an item was taken.
      useStore.setState({ loot: { mobId: mob.id, items: [...mob.lootItems], x: s.loot.x, y: s.loot.y } });
    }
    this.syncStore(true);
  }

  takeAllLoot() {
    const s = useStore.getState();
    if (!s.loot) return;
    // Repeatedly take index 0 until empty.
    for (let i = 0; i < 40 && useStore.getState().loot; i++) this.takeLoot(0);
  }

  // ---------- vendor ----------
  // ---- pet commands (UI intents from the pet frame) ----
  petAttack() {
    const t = this.targetEntity;
    if (this.pet && !this.pet.dead && t?.hostile && !t.dead) this.pet.commandAttack(t);
  }

  petFollow() { this.pet?.commandFollow(); }

  vendorStock() {
    return ['breadLoaf', 'springWater', 'healthPotion', 'manaPotion', 'footmanSword', 'acolyteStaff', 'lightMace', 'longbow', 'paddedVest', 'paddedLegs', 'paddedBoots']
      .map((id) => ITEM_TEMPLATES[id]);
  }

  buyItem(itemId) {
    const tpl = ITEM_TEMPLATES[itemId];
    const price = tpl.buyPrice || tpl.sellPrice * 4;
    if (this.player.money < price) { this.toastOnce('Not enough coin.', 'error'); return; }
    const it = makeItem(itemId);
    if (!this.player.addToBags({ ...it })) { this.toastOnce('Bags are full.', 'error'); return; }
    this.player.money -= price;
    this.audio.play('coin');
    this.syncStore(true);
  }

  sellItem(bagIndex) {
    const item = this.player.bags[bagIndex];
    if (!item) return;
    if (item.questItem) { this.toastOnce('Cannot sell a quest item.', 'error'); return; }
    this.player.money += (item.sellPrice || 1) * item.count;
    this.player.bags[bagIndex] = null;
    this.audio.play('coin');
    this.progressCollect(item.id); // selling may drop collect-quest progress
    this.syncStore(true);
  }

  // ---------- combat intents ----------
  castSlot(slotIndex) {
    const spellId = this.player.actionBar[slotIndex];
    if (!spellId) return;
    const p = this.player;
    // startCast() is silent about success; a new cast bar or a fresh GCD means it took.
    const wasCasting = p.casting, wasGcd = p.gcdUntil;
    p.startCast(spellId);
    if (p.casting === wasCasting && p.gcdUntil === wasGcd) return;
    this.onOffensiveCast(spellId);
  }

  // Classic: using an offensive ability turns your auto-attack on, as long
  // as you have a live hostile target. Called after castSlot's own queued
  // cast fires, and also by the sim when a QUEUED spell (cast while already
  // casting/swinging) fires later on its own.
  onOffensiveCast(spellId) {
    const spell = SPELLS[spellId];
    const t = this.target;
    if ((spell?.damage || spell?.dot) && this.isLiveHostileTarget(t)) this.startAutoAttack();
  }

  // Sim calls this the moment an in-progress cast is interrupted (movement,
  // target died, out of range). Stamps the store so CastBar can flash red
  // briefly instead of just vanishing when `casting` clears.
  onCastInterrupted() {
    useStore.setState({ castInterruptedAt: performance.now() });
  }

  // ---------- death ----------
  onPlayerDeath() {
    this.stopAutoAttack();
    this.clearLockOn();
    this.audio.play('death');
    this.addChat({ from: null, text: `You have died. Release to return to ${isRellaRespawn(this.respawnPoint) ? "Rella's Camp" : 'the abbey'}.`, channel: 'sys' });
    this.syncStore(true);
  }

  releaseSpirit() {
    const destination = isRellaRespawn(this.respawnPoint) ? "Rella's Camp" : 'the abbey';
    this.player.respawn();
    this.pet?.onOwnerRespawn(); // the companion comes back with you, at full health
    this.toastOnce(`You awaken at ${destination}.`, 'info');
    this.syncStore(true);
  }

  // ---------- level ----------
  onLevelUp(level) {
    this.audio.play('levelup');
    this.player.learnSpellsForLevel();
    this.floatingText.spawn(this.player.pos.clone().add(new THREE.Vector3(0, 3, 0)), `LEVEL ${level}!`, 'quest');
    this.spellFX.levelUpPillar(this.player.pos.clone());
    this.toastOnce(`You have reached level ${level}!`, 'level');
    if (level === 10) this.toastOnce('Talent points available! Press N.', 'level');
    this.syncStore(true);
  }

  spendTalent(talentId) {
    const p = this.player;
    if (p.talentPoints <= 0 || p.talents.includes(talentId)) return;
    const def = TALENTS[p.cls].find((t) => t.id === talentId);
    if (!def) return;
    // Tier prerequisites: tier N requires a talent learned in tier N-1.
    if (def.tier > 1) {
      const hasPrev = p.talents.some((id) => TALENTS[p.cls].find((t) => t.id === id)?.tier === def.tier - 1);
      if (!hasPrev) { this.toastOnce(`Requires a tier ${def.tier - 1} talent first.`, 'error'); return; }
    }
    p.talents.push(talentId);
    p.talentPoints--;
    p.recalcStats();
    this.audio.play('quest');
    this.syncStore(true);
  }

  // ---------- chat ----------
  addChat(msg) {
    useStore.getState().addChat(msg);
  }

  sendChat(text) {
    if (!text.trim()) return;
    if (text === '/help') {
      this.addChat({ from: null, text: 'WS move | AD turn | QE strafe | LMB look | RMB steer | LMB/Tab select | RMB enemy attack | F auto-attack | Numpad5 lock-on | 1-0 spells | G interact | B bags | C character | L quests | N talents | M map | /who', channel: 'sys' });
      return;
    }
    if (text === '/who') {
      const names = [this.player.name, ...[...this.remotePlayers.values()].map((r) => r.name)];
      this.addChat({ from: null, text: `${names.length} player(s): ${names.join(', ')}`, channel: 'sys' });
      return;
    }
    if (this.net?.connected) {
      this.net.sendChat(text);
      this.addChat({ from: this.player.name, text, channel: 'say' });
    } else {
      this.addChat({ from: this.player.name, text, channel: 'say' });
    }
  }

  // Dedupes identical toasts fired in a burst (e.g. a repeatedly-interrupted
  // cast spamming "Out of range") — same text within ~1.5s is suppressed.
  toastOnce(text, kind) {
    const now = performance.now();
    const last = this._toastLog.get(text);
    if (last !== undefined && now - last < 1500) return;
    this._toastLog.set(text, now);
    useStore.getState().toast(text, kind);
  }

  // ---------- persistence ----------
  serialize() {
    const p = this.player;
    const equipment = {};
    for (const [slot, it] of Object.entries(p.equipment)) if (it) equipment[slot] = it.id;
    const bags = [];
    p.bags.forEach((b, i) => { if (b) bags.push({ i, id: b.id, count: b.count }); });
    return {
      v: 3,
      name: p.name, cls: p.cls, level: p.level, xp: p.xp, money: p.money,
      talentPoints: p.talentPoints, talents: [...p.talents],
      actionBar: [...p.actionBar],
      equipment, bags,
      questState: JSON.parse(JSON.stringify(this.questState)),
      position: [p.pos.x, p.pos.z],
      respawnPoint: [...(this.respawnPoint || [0, 10])],
    };
  }

  save() {
    if (!this._started || this.player.dead) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.serialize())); } catch { /* full/blocked */ }
  }

  static loadSave() {
    for (const key of [SAVE_KEY, ...LEGACY_SAVE_KEYS]) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const migrated = migrateSave(JSON.parse(raw));
        if (!migrated) continue;
        if (key !== SAVE_KEY) localStorage.setItem(SAVE_KEY, JSON.stringify(migrated));
        return migrated;
      } catch { /* Ignore one malformed key and try the next supported schema. */ }
    }
    return null;
  }

  applySave(save) {
    const p = this.player;
    const migrated = migrateSave(save) || {};
    p.level = migrated.level || 1;
    p.xp = migrated.xp || 0;
    p.money = migrated.money ?? p.money;
    p.talentPoints = migrated.talentPoints || 0;
    p.talents = migrated.talents || [];
    p.recalcStats();
    p.hp = p.maxHp;
    if (p.classDef.resource !== 'rage') p.resource = p.maxResource;
    p.spells = spellsKnownAt(p.cls, p.level).map((s) => s.id);
    if (Array.isArray(migrated.actionBar) && migrated.actionBar.length === 10) {
      p.actionBar = migrated.actionBar.map((id) => (id && p.spells.includes(id) ? id : null));
      for (const id of p.spells) if (!p.actionBar.includes(id)) {
        const free = p.actionBar.indexOf(null);
        if (free >= 0) p.actionBar[free] = id;
      }
    }
    for (const [slot, id] of Object.entries(migrated.equipment || {})) {
      if (ITEM_TEMPLATES[id]) p.equipment[slot] = makeItem(id);
    }
    for (const b of migrated.bags || []) {
      if (ITEM_TEMPLATES[b.id] && b.i >= 0 && b.i < p.bags.length) {
        p.bags[b.i] = makeItem(b.id, b.count || 1);
      }
    }
    p.recalcStats();
    p._equipWeaponVisual();
    this.questState = migrated.questState || {};
    if (Array.isArray(migrated.position) && migrated.position.length >= 2) {
      const x = Number(migrated.position[0]);
      const z = Number(migrated.position.length >= 3 ? migrated.position[2] : migrated.position[1]);
      if (Number.isFinite(x) && Number.isFinite(z)) {
        p.group.position.set(x, this.world.groundHeight(x, z), z);
      }
    }
    if (Array.isArray(migrated.respawnPoint)) {
      // The prior plateau placed Rella at (0,-310). Preserve the player's
      // earned bind while migrating that checkpoint to the expanded world.
      this.respawnPoint = Math.hypot(migrated.respawnPoint[0], migrated.respawnPoint[1] + 310) < 1
        ? [...RELLA_RESPAWN]
        : migrated.respawnPoint;
    }
    this.refreshQuestUI();
    this.updateNpcMarkers();
  }

  // Debug/testing helper: give an item by template id.
  debugGive(itemId, count = 1) {
    this.player.addToBags(makeItem(itemId, count));
    this.syncStore(true);
  }

  // ---------- store sync ----------
  syncStore(force) {
    const now = performance.now();
    if (!force && now - this._lastSync < 150) return;
    this._lastSync = now;
    const p = this.player;
    useStore.setState({
      pet: this.pet ? {
        templateId: this.pet.templateId, name: this.pet.name, level: this.pet.level,
        hp: Math.round(this.pet.hp), maxHp: this.pet.maxHp,
        attackDamage: this.pet.attackDamage, armor: this.pet.armor, crit: this.pet.crit,
        cadence: this.pet.cadence,
        stats: { ...this.pet.stats },
        dead: this.pet.dead, passive: this.pet.passive, petState: this.pet.petState,
      } : null,
      player: {
        name: p.name, cls: p.cls, classDef: { name: p.classDef.name, color: p.classDef.color, resource: p.classDef.resource },
        level: p.level, xp: p.xp, xpToNext: xpToNext(p.level),
        hp: Math.round(p.hp), maxHp: p.maxHp,
        resource: Math.round(p.resource), maxResource: p.maxResource, resourceName: p.resourceName,
        stats: { ...p.stats }, armor: p.armor, crit: p.crit,
        buffs: p.buffs.map((b) => ({ id: b.id, name: b.name, icon: b.icon, until: b.until })),
        spells: [...p.spells],
        actionBar: [...p.actionBar],
        equipment: { ...p.equipment },
        bags: [...p.bags],
        money: p.money,
        talentPoints: p.talentPoints, talents: [...p.talents],
        inCombat: p.inCombat, dead: p.dead,
        eating: p.eating, drinking: p.drinking,
      },
      casting: p.casting ? { spellId: p.casting.spell.id, name: p.casting.spell.name, icon: p.casting.spell.icon, start: p.casting.start, duration: p.casting.duration } : null,
      cooldowns: { ...p.cooldowns },
      gcdUntil: p.gcdUntil,
      lockOn: this.cameraRig.lockOnActive,
    });
    this.syncTarget();
  }

  syncTarget() {
    const t = this.target;
    if (!t) { useStore.setState({ target: null }); return; }
    const kind = t.tpl ? 'mob' : t.def ? 'npc' : 'player';
    const reaction = kind === 'mob' ? (t.tpl.neutral ? 'neutral' : 'hostile') : 'friendly';
    const hp = Number.isFinite(t.hp) ? Math.round(t.hp) : null;
    const maxHp = Number.isFinite(t.maxHp) && t.maxHp > 0 ? t.maxHp : null;
    const hpPct = hp != null && maxHp != null ? Math.max(0, Math.min(1, hp / maxHp)) : null;
    useStore.setState({
      target: {
        kind, id: t.id, name: t.name || t.tpl?.name,
        level: t.tpl?.level ?? this.player.level,
        hp, maxHp, hpPct,
        hostile: !!t.hostile, reaction, elite: !!t.elite, dead: !!t.dead,
        lockable: kind === 'mob' && this.isLiveHostileTarget(t),
        cls: t.cls,
      },
    });
  }

  // ---------- main loop ----------
  update(dt, t) {
    if (!this._started) return;
    const p = this.player;

    // Server reconciliation, DoTs, and death can invalidate a target between
    // input frames. Keep combat and lock-on tied to a live hostile entity.
    if (this.target?.dead) {
      this.stopAutoAttack();
      if (this.cameraRig.lockOnActive) this.clearLockOn();
    }
    if (this.cameraRig.lockOnActive && (this.cameraRig.lockTarget !== this.target || !this.isLiveHostileTarget())) {
      this.clearLockOn();
    }

    // Mouse look. RMB drag steers the CHARACTER — the camera is welded behind
    // voluntary facing, so steering and looking are the same act and there is
    // no facing pop the moment you start moving. LMB drag orbits the rig alone.
    // Both apply 1:1; pitch is shared.
    const look = this.input.consumeLook();
    if (this.cameraRig.lockOnActive && this.input.isManualDrag()) this.clearLockOn();
    let weldDelta = 0;
    if (this.input.rmb) {
      weldDelta = -look.dx * MOUSE_YAW;
      p.group.rotation.y += weldDelta;
      this.cameraRig.applyPitch(look.dy);
    } else if (this.input.lmb) {
      this.cameraRig.applyOrbit(look.dx, look.dy);
    }
    if (look.wheel) this.cameraRig.zoom(look.wheel);

    p.update(dt, t);
    weldDelta += p.cameraTurnDelta;
    this.pet?.update(dt, t);
    for (const mob of this.mobs.values()) mob.update(dt, t);
    for (const npc of this.npcs.values()) npc.update(dt, t);
    for (const rp of this.remotePlayers.values()) rp.update(dt, t);
    this.floatingText.update(dt);
    this.spellFX.update(dt, (tracked) => tracked.dead ? null : tracked.pos.clone().add(new THREE.Vector3(0, tracked.height * 0.6, 0)));
    this.world.setShadowTarget(p.pos);
    this.world.update(dt, t);
    // An LMB orbit offset bleeds back to directly-behind once you move outside
    // combat. During auto-attack it must not drag the camera toward the target
    // as Player visually auto-faces it.
    if (p.moving && !this.input.lmb && !this.autoAttack && !this.cameraRig.lockOnActive) this.cameraRig.recenter(dt);
    this.cameraRig.update(p.pos, p.group.rotation.y, dt, this.world, weldDelta);

    // Zone changes.
    const zone = this.world.zoneAt(p.pos);
    if (zone !== this._zone) {
      this._zone = zone;
      useStore.setState({ zoneName: ZONE_NAMES[zone] || 'Dawnreach Plateau', zoneToast: Date.now() });
      this.audio.setZone(zone === 'town' ? 'town' : zone);
    }

    // Explore objectives, throttled.
    if (!this._exploreT || t - this._exploreT > 0.5) {
      this._exploreT = t;
      this.checkExploreObjectives();
      // Rella's Camp respawn bind (FF14 aetheryte-style checkpoint).
      if (
        this.questState.descentAmbush?.status === 'completed' &&
        !isRellaRespawn(this.respawnPoint) &&
        Math.hypot(p.pos.x - RELLA_RESPAWN[0], p.pos.z - RELLA_RESPAWN[1]) < 12
      ) {
        this.respawnPoint = [...RELLA_RESPAWN];
        this.toastOnce('Rella\'s Camp is now your respawn point.', 'quest');
        this.addChat({ from: null, text: 'Respawn point set: Rella\'s Camp.', channel: 'sys' });
        this.audio.play('quest');
      }
    }

    // Ambient one-shots: abbey bell in town, birdsong in the greener biomes.
    if (!this._ambientT || t > this._ambientT) {
      if (this._zone === 'town') {
        this.audio.play('bell');
        this._ambientT = t + 18 + Math.random() * 14;
      } else if (['dawnmeadow', 'mistwood', 'amberstep'].includes(this._zone)) {
        this.audio.play('bird');
        this._ambientT = t + 4 + Math.random() * 7;
      } else {
        this._ambientT = t + 10;
      }
    }

    // Network move send.
    if (this.net?.connected) {
      this.net.sendMove([+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)], +p.group.rotation.y.toFixed(2), p.moving, p.speed);
    }

    this.syncStore(false);
  }

  // Nameplate projection data for the React overlay.
  getNameplates() {
    const cam = this.engine.camera;
    const out = [];
    const w = window.innerWidth, h = window.innerHeight;
    const v = new THREE.Vector3();
    const push = (id, pos, height, data) => {
      v.copy(pos);
      v.y += height + 0.5;
      const dist = cam.position.distanceTo(v);
      if (dist > 55) return;
      v.project(cam);
      if (v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05) return;
      out.push({
        id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        ...data,
      });
    };
    for (const mob of this.mobs.values()) {
      if (mob.dead) continue;
      const targeted = this.target === mob;
      push(`m${mob.id}`, mob.pos, mob.height, {
        name: mob.tpl.name, level: mob.tpl.level, kind: 'mob',
        hpPct: mob.hp / mob.maxHp, reaction: mob.tpl.neutral ? 'neutral' : 'hostile',
        elite: mob.elite, targeted,
        aggro: mob.aggroed,
      });
    }
    for (const npc of this.npcs.values()) {
      push(`n${npc.id}`, npc.pos, npc.model.height, {
        name: npc.name, kind: 'npc', reaction: 'friendly', role: npc.def.role,
        questMarker: npc.markerState, targeted: this.target === npc,
      });
    }
    for (const rp of this.remotePlayers.values()) {
      push(`p${rp.id}`, rp.pos, rp.height, {
        name: rp.name, kind: 'player', reaction: 'friendly', targeted: this.target === rp, cls: rp.cls,
      });
    }
    return out;
  }
}

let _game = null;
export function createGame(canvas) {
  _game = new Game(canvas);
  if (typeof window !== 'undefined') window.__game = _game;
  return _game;
}
export function getGame() { return _game; }
