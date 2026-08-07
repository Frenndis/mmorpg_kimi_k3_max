// Central game store (zustand). The 3D sim writes here; React UI reads here.
// UI intents (cast spell, loot, quest actions) call methods on the Game
// singleton (src/game/Game.js) directly — the store is for reactive state.

import { create } from 'zustand';

let nextUiMessageId = 1;
const uiMessageId = () => `${Date.now()}-${nextUiMessageId++}`;

export const useStore = create((set, get) => ({
  // ---- meta ----
  phase: 'character-select', // 'character-select' | 'playing'
  connected: false,          // multiplayer connection state
  playerCount: 1,

  // ---- player ----
  player: null, // created at spawn; see Game#createCharacter for shape
  pet: null,    // { templateId, name, level, hp, maxHp, stats, dead, passive, petState }

  // ---- target ----
  target: null, // { kind, id, name, level, hp, maxHp, hpPct, hostile, reaction, elite, dead, lockable, cls }
  lockOn: false, // explicit camera lock-on state; selection and attacks never set this

  // ---- combat feedback ----
  casting: null, // { spellId, name, icon, start, duration }
  cooldowns: {}, // spellId -> readyAt (ms timestamp)
  gcdUntil: 0,
  castInterruptedAt: 0, // performance.now() timestamp of the last interrupted cast; CastBar flashes red briefly after this

  // ---- mobs (UI-visible subset; positions live in the sim) ----
  mobBars: {}, // mobId -> { hp, maxHp } updated sparsely for nameplates/target

  // ---- loot / vendor / dialog ----
  loot: null,    // { mobId, items: [itemInstance] }
  vendor: null,  // { npcId, name }
  dialog: null,  // { npcId, name, offers: [{quest, phase}], greeting }
  trainer: null, // { npcId, name } — opens spell/training panel

  // ---- chat ----
  chat: [], // { id, from, text, channel, ts }

  // ---- notifications ----
  toasts: [], // { id, text, kind }

  // ---- UI windows ----
  windows: { bags: false, character: false, quests: false, talents: false, help: false, map: false },

  // ---- quest progress pings (center-screen "Item: 2/6", stacked, auto-expire) ----
  questPings: [],

  // ---- zone banner ----
  zoneName: '',
  zoneToast: 0, // increments to retrigger banner animation

  // ---- actions ----
  set: (partial) => set(partial),
  patchPlayer: (patch) => set({ player: { ...get().player, ...patch } }),
  addChat: (msg) => set({ chat: [...get().chat.slice(-80), { ...msg, id: uiMessageId(), ts: Date.now() }] }),
  toast: (text, kind = 'info') => {
    const id = uiMessageId();
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 4000);
  },
  toggleWindow: (name) =>
    set({ windows: { ...get().windows, [name]: !get().windows[name] } }),
  closeWindow: (name) => set({ windows: { ...get().windows, [name]: false } }),
}));

// Convenience non-hook accessor for the sim.
export const store = useStore;

// Exposed for debugging / headless playtests.
if (typeof window !== 'undefined') window.__store = useStore;
