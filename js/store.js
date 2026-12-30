// Pure Application State Store & Domain Logic (Separated from UI)
import { COOLDOWN_DAYS, COOLDOWN_MS, createSampleData } from './constants.js';
import {
  createEmptyState,
  generateId,
  loadState,
  mergeState,
  saveState,
  serializeBackup
} from './storage.js';
import { colorDistance, getSimilarityLabel, normalizeHex } from './colorExtractor.js';

let state = loadState();
const listeners = new Set();

function notify() {
  for (const fn of listeners) {
    fn(state);
  }
}

function persistAndNotify() {
  state.updatedAt = saveState(state);
  notify();
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* ---------- Inventory CRUD ---------- */

export function addInk(input) {
  const now = Date.now();
  const entry = {
    id: generateId('ink'),
    brand: String(input.brand || '').trim() || '未標註品牌',
    name: String(input.name || '').trim() || '未命名墨水',
    family: input.family || 'black',
    hex: normalizeHex(input.hex) || '#2F3E4E',
    capacityMl: Math.max(1, Math.min(1000, Number(input.capacityMl) || 30)),
    remainingPct: Math.max(0, Math.min(100, Math.round(Number(input.remainingPct ?? 100)))),
    isInked: Boolean(input.isInked),
    note: String(input.note || '').trim(),
    createdAt: now,
    updatedAt: now
  };
  state = {
    ...state,
    inks: [entry, ...state.inks]
  };
  persistAndNotify();
  return entry;
}

export function updateInk(id, patch) {
  const now = Date.now();
  let updated = null;
  const nextInks = state.inks.map((ink) => {
    if (ink.id !== id) return ink;
    updated = {
      ...ink,
      brand: patch.brand !== undefined ? (String(patch.brand).trim() || '未標註品牌') : ink.brand,
      name: patch.name !== undefined ? (String(patch.name).trim() || '未命名墨水') : ink.name,
      family: patch.family !== undefined ? patch.family : ink.family,
      hex: patch.hex !== undefined ? (normalizeHex(patch.hex) || ink.hex) : ink.hex,
      capacityMl: patch.capacityMl !== undefined ? Math.max(1, Math.min(1000, Number(patch.capacityMl) || ink.capacityMl)) : ink.capacityMl,
      remainingPct: patch.remainingPct !== undefined ? Math.max(0, Math.min(100, Math.round(Number(patch.remainingPct)))) : ink.remainingPct,
      isInked: patch.isInked !== undefined ? Boolean(patch.isInked) : ink.isInked,
      note: patch.note !== undefined ? String(patch.note).trim() : ink.note,
      updatedAt: now
    };
    return updated;
  });

  if (!updated) return null;
  state = { ...state, inks: nextInks };
  persistAndNotify();
  return updated;
}

export function toggleInkInked(id) {
  const target = state.inks.find((i) => i.id === id);
  if (!target) return null;
  return updateInk(id, { isInked: !target.isInked });
}

export function deleteInk(id) {
  state = {
    ...state,
    inks: state.inks.filter((i) => i.id !== id)
  };
  persistAndNotify();
}

export function getInventoryStats() {
  const totalBottles = state.inks.length;
  const inkedCount = state.inks.filter((i) => i.isInked).length;
  const totalRemainingMl = state.inks.reduce((acc, i) => {
    return acc + (i.capacityMl * i.remainingPct) / 100;
  }, 0);
  return {
    totalBottles,
    inkedCount,
    totalRemainingMl: Math.round(totalRemainingMl * 10) / 10
  };
}

/* ---------- Cooldown Wishlist & Anti-Impulse Domain Logic ---------- */

export function addWishlistItem(input) {
  const now = Date.now();
  const entry = {
    id: generateId('wish'),
    brand: String(input.brand || '').trim() || '未標註品牌',
    name: String(input.name || '').trim() || '未命名墨水',
    family: input.family || 'black',
    hex: normalizeHex(input.hex) || '#2F3E4E',
    note: String(input.note || '').trim(),
    createdAt: now,
    cooldownEndsAt: now + COOLDOWN_MS
  };
  state = {
    ...state,
    wishlist: [entry, ...state.wishlist]
  };
  persistAndNotify();
  return entry;
}

export function getCooldownStatus(item, now = Date.now()) {
  const remainingMs = Math.max(0, item.cooldownEndsAt - now);
  const isReady = remainingMs === 0;
  const totalMs = Math.max(1, item.cooldownEndsAt - item.createdAt);
  const elapsedMs = Math.max(0, Math.min(totalMs, now - item.createdAt));
  const progressPercent = Math.round((elapsedMs / totalMs) * 100);
  const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const elapsedDays = Math.min(COOLDOWN_DAYS, Math.floor(elapsedMs / (24 * 60 * 60 * 1000)) + 1);

  const unlockDate = new Date(item.cooldownEndsAt);
  const y = unlockDate.getFullYear();
  const m = String(unlockDate.getMonth() + 1).padStart(2, '0');
  const d = String(unlockDate.getDate()).padStart(2, '0');

  return {
    isReady,
    remainingMs,
    remainingDays,
    remainingHours,
    elapsedDays,
    progressPercent,
    unlockDateStr: `${y}-${m}-${d}`
  };
}

/**
 * Returns owned inks in the same color family, sorted by closest color match to targetHex.
 */
export function getSameFamilyOwnedInks(familyId, targetHex = null) {
  const matched = state.inks.filter((ink) => ink.family === familyId);
  const enriched = matched.map((ink) => {
    const distance = targetHex ? colorDistance(targetHex, ink.hex) : 999;
    return {
      ...ink,
      remainingMl: Math.round(((ink.capacityMl * ink.remainingPct) / 100) * 10) / 10,
      distance,
      similarityLabel: targetHex ? getSimilarityLabel(distance) : ''
    };
  });
  enriched.sort((a, b) => a.distance - b.distance);
  return enriched;
}

export function extinguishWishlistItem(id) {
  const exists = state.wishlist.some((w) => w.id === id);
  if (!exists) return false;
  state = {
    ...state,
    wishlist: state.wishlist.filter((w) => w.id !== id),
    stats: {
      ...state.stats,
      extinguishedCount: (state.stats?.extinguishedCount || 0) + 1
    }
  };
  persistAndNotify();
  return true;
}

export function extendWishlistCooldown(id) {
  const now = Date.now();
  state = {
    ...state,
    wishlist: state.wishlist.map((w) =>
      w.id === id
        ? { ...w, createdAt: now, cooldownEndsAt: now + COOLDOWN_MS }
        : w
    )
  };
  persistAndNotify();
}

export function promoteWishlistToInventory(id, extra = {}) {
  const item = state.wishlist.find((w) => w.id === id);
  if (!item) return { ok: false, error: '找不到該筆願望清單項目。' };

  const status = getCooldownStatus(item);
  if (!status.isReady) {
    return {
      ok: false,
      error: `尚在 30 天冷靜期內（剩餘 ${status.remainingDays} 天），無法轉入墨水庫。`
    };
  }

  const now = Date.now();
  const newInk = {
    id: generateId('ink'),
    brand: item.brand,
    name: item.name,
    family: item.family,
    hex: item.hex,
    capacityMl: Math.max(1, Number(extra.capacityMl) || 30),
    remainingPct: 100,
    isInked: Boolean(extra.isInked),
    note: item.note,
    createdAt: now,
    updatedAt: now
  };

  state = {
    ...state,
    inks: [newInk, ...state.inks],
    wishlist: state.wishlist.filter((w) => w.id !== id)
  };
  persistAndNotify();
  return { ok: true, ink: newInk };
}

/* ---------- Data Management / Backup ---------- */

export function exportBackupJson() {
  return serializeBackup(state);
}

export function importBackupData(incomingData, mode = 'replace') {
  if (mode === 'merge') {
    state = mergeState(state, incomingData);
  } else {
    state = {
      inks: incomingData.inks,
      wishlist: incomingData.wishlist,
      stats: {
        extinguishedCount: incomingData.stats?.extinguishedCount || 0
      },
      updatedAt: Date.now()
    };
  }
  persistAndNotify();
}

export function loadSampleDataset() {
  const sample = createSampleData();
  state = {
    ...sample,
    updatedAt: Date.now()
  };
  persistAndNotify();
}

export function clearAllData() {
  state = createEmptyState();
  persistAndNotify();
}
