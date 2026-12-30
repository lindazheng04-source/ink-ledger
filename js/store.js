// Pure Application State Store & Domain Logic (Separated from UI)
import { COOLDOWN_DAYS, COOLDOWN_MS, PAPER_LAYOUTS, PAPER_TYPES, createSampleData } from './constants.js';
import {
  createEmptyState,
  generateId,
  loadState,
  mergeState,
  saveState,
  serializeBackup
} from './storage.js';
import { colorDistance, normalizeHex } from './colorExtractor.js';
import { t } from './i18n.js';

let state = loadState();
const listeners = new Set();

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function formatMl(value) {
  const rounded = round2(Number(value) || 0);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
}

export function formatPenDisplayName(pen) {
  if (!pen) return '';
  const base = [pen.brand, pen.name].filter(Boolean).join(' ').trim();
  return pen.nib ? `${base} (${pen.nib})` : base;
}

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
  const capacityMl = Math.max(1, Math.min(1000, round2(Number(input.capacityMl) || 30)));
  let remainingMl;
  if (input.remainingMl !== undefined && Number.isFinite(Number(input.remainingMl))) {
    remainingMl = Math.max(0, Math.min(capacityMl, round2(Number(input.remainingMl))));
  } else {
    const pct = Math.max(0, Math.min(100, Number(input.remainingPct ?? 100)));
    remainingMl = round2((capacityMl * pct) / 100);
  }
  const remainingPct = Math.max(0, Math.min(100, Math.round((remainingMl / capacityMl) * 100)));

  const entry = {
    id: generateId('ink'),
    brand: String(input.brand || '').trim() || t('common.unlabeledBrand'),
    name: String(input.name || '').trim() || t('common.unnamedInk'),
    family: input.family || 'black',
    hex: normalizeHex(input.hex) || '#2F3E4E',
    capacityMl,
    remainingMl,
    remainingPct,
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
    const capacityMl = patch.capacityMl !== undefined
      ? Math.max(1, Math.min(1000, round2(Number(patch.capacityMl) || ink.capacityMl)))
      : ink.capacityMl;

    let remainingMl = ink.remainingMl;
    if (patch.remainingMl !== undefined && Number.isFinite(Number(patch.remainingMl))) {
      remainingMl = Math.max(0, Math.min(capacityMl, round2(Number(patch.remainingMl))));
    } else if (patch.remainingPct !== undefined && Number.isFinite(Number(patch.remainingPct))) {
      const pct = Math.max(0, Math.min(100, Number(patch.remainingPct)));
      remainingMl = round2((capacityMl * pct) / 100);
    } else {
      remainingMl = Math.min(capacityMl, remainingMl);
    }
    const remainingPct = capacityMl > 0
      ? Math.max(0, Math.min(100, Math.round((remainingMl / capacityMl) * 100)))
      : 0;

    updated = {
      ...ink,
      brand: patch.brand !== undefined ? (String(patch.brand).trim() || t('common.unlabeledBrand')) : ink.brand,
      name: patch.name !== undefined ? (String(patch.name).trim() || t('common.unnamedInk')) : ink.name,
      family: patch.family !== undefined ? patch.family : ink.family,
      hex: patch.hex !== undefined ? (normalizeHex(patch.hex) || ink.hex) : ink.hex,
      capacityMl,
      remainingMl,
      remainingPct,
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

export function deleteInk(id) {
  const now = Date.now();
  state = {
    ...state,
    inks: state.inks.filter((i) => i.id !== id),
    pens: (state.pens || []).map((p) =>
      p.currentInkId === id ? { ...p, currentInkId: null, updatedAt: now } : p
    )
  };
  persistAndNotify();
}

export function getPensUsingInk(inkId) {
  return (state.pens || []).filter((p) => p.currentInkId === inkId);
}

export function getInventoryStats() {
  const totalBottles = state.inks.length;
  const inkedCount = state.inks.filter((i) => i.isInked || getPensUsingInk(i.id).length > 0).length;
  const totalRemainingMl = round2(
    state.inks.reduce((acc, i) => acc + (Number(i.remainingMl) || 0), 0)
  );
  return {
    totalBottles,
    inkedCount,
    totalRemainingMl
  };
}

/* ---------- Pens CRUD & Inking with Automatic Capacity Deduction ---------- */

export function addPen(input) {
  const now = Date.now();
  const brand = String(input.brand || '').trim();
  const name = String(input.name || '').trim();
  if (!brand && !name) return null;

  const fillNum = Number(input.fillCapacityMl);
  const fillCapacityMl = Number.isFinite(fillNum) && fillNum > 0
    ? Math.min(20, Math.max(0.05, round2(fillNum)))
    : 0.8;

  const pen = {
    id: generateId('pen'),
    brand,
    name: name || brand,
    nib: String(input.nib || '').trim().slice(0, 30),
    fillCapacityMl,
    currentInkId: input.currentInkId || null,
    note: String(input.note || '').trim().slice(0, 300),
    lastInkedAt: input.currentInkId ? now : null,
    createdAt: now,
    updatedAt: now
  };

  state = {
    ...state,
    pens: [pen, ...(state.pens || [])]
  };
  persistAndNotify();
  return pen;
}

export function updatePen(id, patch) {
  const now = Date.now();
  let updated = null;
  const nextPens = (state.pens || []).map((pen) => {
    if (pen.id !== id) return pen;
    const fillNum = patch.fillCapacityMl !== undefined ? Number(patch.fillCapacityMl) : pen.fillCapacityMl;
    const fillCapacityMl = Number.isFinite(fillNum) && fillNum > 0
      ? Math.min(20, Math.max(0.05, round2(fillNum)))
      : pen.fillCapacityMl;

    updated = {
      ...pen,
      brand: patch.brand !== undefined ? String(patch.brand).trim() : pen.brand,
      name: patch.name !== undefined ? (String(patch.name).trim() || pen.name) : pen.name,
      nib: patch.nib !== undefined ? String(patch.nib).trim().slice(0, 30) : pen.nib,
      fillCapacityMl,
      note: patch.note !== undefined ? String(patch.note).trim().slice(0, 300) : pen.note,
      updatedAt: now
    };
    return updated;
  });

  if (!updated) return null;
  state = { ...state, pens: nextPens };
  persistAndNotify();
  return updated;
}

export function deletePen(id) {
  const target = (state.pens || []).find((p) => p.id === id);
  if (!target) return;
  const prevInkId = target.currentInkId;
  const nextPens = (state.pens || []).filter((p) => p.id !== id);
  const nextInks = syncInkInkedFlag(state.inks, nextPens, prevInkId);

  state = {
    ...state,
    pens: nextPens,
    inks: nextInks
  };
  persistAndNotify();
}

function syncInkInkedFlag(inks, pens, affectedInkId) {
  if (!affectedInkId) return inks;
  const stillHasPen = pens.some((p) => p.currentInkId === affectedInkId);
  return inks.map((ink) =>
    ink.id === affectedInkId ? { ...ink, isInked: stillHasPen } : ink
  );
}

export function recordInking({
  inkId,
  penId = null,
  newPen = null,
  amountMl = null,
  deductFromInk = true
}) {
  const ink = state.inks.find((i) => i.id === inkId);
  if (!ink) return { ok: false, error: t('err.inkNotFound') };

  const now = Date.now();
  let nextPens = [...(state.pens || [])];
  let targetPen = null;
  let previousInkId = null;

  if (penId) {
    targetPen = nextPens.find((p) => p.id === penId);
    if (!targetPen) return { ok: false, error: t('err.penNotFound') };
    previousInkId = targetPen.currentInkId;
  } else if (newPen && (String(newPen.name || '').trim() || String(newPen.brand || '').trim())) {
    const fillCap = Number(newPen.fillCapacityMl);
    const validCap = Number.isFinite(fillCap) && fillCap > 0
      ? Math.min(20, Math.max(0.05, round2(fillCap)))
      : 0.8;

    targetPen = {
      id: generateId('pen'),
      brand: String(newPen.brand || '').trim(),
      name: String(newPen.name || '').trim() || String(newPen.brand || '').trim(),
      nib: String(newPen.nib || '').trim().slice(0, 30),
      fillCapacityMl: validCap,
      currentInkId: ink.id,
      note: String(newPen.note || '').trim().slice(0, 300),
      lastInkedAt: now,
      createdAt: now,
      updatedAt: now
    };
    if (newPen.saveToPens !== false) {
      nextPens = [targetPen, ...nextPens];
    }
  } else {
    return { ok: false, error: t('err.needPen') };
  }

  const requestedAmount = amountMl !== null && Number.isFinite(Number(amountMl)) && Number(amountMl) >= 0
    ? round2(Number(amountMl))
    : targetPen.fillCapacityMl;

  nextPens = nextPens.map((p) =>
    p.id === targetPen.id
      ? { ...p, currentInkId: ink.id, lastInkedAt: now, updatedAt: now }
      : p
  );

  const actualDeducted = deductFromInk ? Math.min(ink.remainingMl, requestedAmount) : 0;
  const nextRemainingMl = deductFromInk
    ? Math.max(0, round2(ink.remainingMl - requestedAmount))
    : ink.remainingMl;
  const nextRemainingPct = ink.capacityMl > 0
    ? Math.max(0, Math.min(100, Math.round((nextRemainingMl / ink.capacityMl) * 100)))
    : 0;

  let nextInks = state.inks.map((i) =>
    i.id === ink.id
      ? {
          ...i,
          remainingMl: nextRemainingMl,
          remainingPct: nextRemainingPct,
          isInked: true,
          updatedAt: now
        }
      : i
  );

  if (previousInkId && previousInkId !== ink.id) {
    nextInks = syncInkInkedFlag(nextInks, nextPens, previousInkId);
  }

  const logEntry = {
    id: generateId('log'),
    inkId: ink.id,
    penId: targetPen.id,
    penLabel: formatPenDisplayName(targetPen),
    inkLabel: `${ink.brand} · ${ink.name}`,
    inkHex: ink.hex,
    amountMl: requestedAmount,
    deducted: Boolean(deductFromInk),
    timestamp: now
  };

  state = {
    ...state,
    inks: nextInks,
    pens: nextPens,
    inkingLogs: [logEntry, ...(state.inkingLogs || [])].slice(0, 200)
  };
  persistAndNotify();

  return {
    ok: true,
    pen: targetPen,
    deductedMl: round2(actualDeducted),
    remainingMl: nextRemainingMl,
    remainingPct: nextRemainingPct,
    log: logEntry
  };
}

export function uninkPen(penId) {
  const pen = (state.pens || []).find((p) => p.id === penId);
  if (!pen || !pen.currentInkId) return false;
  const prevInkId = pen.currentInkId;
  const now = Date.now();

  const nextPens = state.pens.map((p) =>
    p.id === penId ? { ...p, currentInkId: null, updatedAt: now } : p
  );
  const nextInks = syncInkInkedFlag(state.inks, nextPens, prevInkId);

  state = {
    ...state,
    pens: nextPens,
    inks: nextInks
  };
  persistAndNotify();
  return true;
}

export function uninkAllPensForInk(inkId) {
  const now = Date.now();
  const nextPens = (state.pens || []).map((p) =>
    p.currentInkId === inkId ? { ...p, currentInkId: null, updatedAt: now } : p
  );
  const nextInks = state.inks.map((i) =>
    i.id === inkId ? { ...i, isInked: false, updatedAt: now } : i
  );
  state = {
    ...state,
    pens: nextPens,
    inks: nextInks
  };
  persistAndNotify();
}

export function getPenStats() {
  const pens = state.pens || [];
  const totalPens = pens.length;
  const inkedPens = pens.filter((p) => Boolean(p.currentInkId)).length;
  const totalFills = (state.inkingLogs || []).length;
  return { totalPens, inkedPens, totalFills };
}

/* ---------- Papers CRUD (Minimalist Whole-Pad Tracker) ---------- */

export function addPaper(input) {
  const name = String(input.name || '').trim();
  if (!name) return null;

  const totalSheets = Math.max(1, Math.min(10000, Math.round(Number(input.totalSheets) || 50)));
  const rawRem = input.remainingSheets !== undefined ? Math.round(Number(input.remainingSheets)) : totalSheets;
  const remainingSheets = Number.isFinite(rawRem)
    ? Math.max(0, Math.min(totalSheets, rawRem))
    : totalSheets;
  const now = Date.now();

  const entry = {
    id: generateId('paper'),
    name: name.slice(0, 120),
    layout: PAPER_LAYOUTS.includes(input.layout) ? input.layout : 'lined',
    paperType: PAPER_TYPES.includes(input.paperType) ? input.paperType : 'daily',
    totalSheets,
    remainingSheets,
    createdAt: now,
    updatedAt: now
  };

  state = {
    ...state,
    papers: [entry, ...(state.papers || [])]
  };
  persistAndNotify();
  return entry;
}

export function updatePaper(id, patch) {
  const now = Date.now();
  let updated = null;
  const nextPapers = (state.papers || []).map((paper) => {
    if (paper.id !== id) return paper;
    const totalSheets = patch.totalSheets !== undefined
      ? Math.max(1, Math.min(10000, Math.round(Number(patch.totalSheets) || paper.totalSheets)))
      : paper.totalSheets;

    const rawRem = patch.remainingSheets !== undefined
      ? Math.round(Number(patch.remainingSheets))
      : paper.remainingSheets;
    const remainingSheets = Number.isFinite(rawRem)
      ? Math.max(0, Math.min(totalSheets, rawRem))
      : Math.min(totalSheets, paper.remainingSheets);

    updated = {
      ...paper,
      name: patch.name !== undefined ? (String(patch.name).trim().slice(0, 120) || paper.name) : paper.name,
      layout: patch.layout !== undefined && PAPER_LAYOUTS.includes(patch.layout) ? patch.layout : paper.layout,
      paperType: patch.paperType !== undefined && PAPER_TYPES.includes(patch.paperType) ? patch.paperType : paper.paperType,
      totalSheets,
      remainingSheets,
      updatedAt: now
    };
    return updated;
  });

  if (!updated) return null;
  state = { ...state, papers: nextPapers };
  persistAndNotify();
  return updated;
}

export function adjustPaperSheets(id, delta) {
  const paper = (state.papers || []).find((p) => p.id === id);
  if (!paper) return null;
  const nextRem = Math.max(0, Math.min(paper.totalSheets, paper.remainingSheets + delta));
  if (nextRem === paper.remainingSheets) return paper;
  return updatePaper(id, { remainingSheets: nextRem });
}

export function deletePaper(id) {
  state = {
    ...state,
    papers: (state.papers || []).filter((p) => p.id !== id)
  };
  persistAndNotify();
}

/* ---------- Hold List (30-Day Wishlist) Domain Logic ---------- */

export function addWishlistItem(input) {
  const now = Date.now();
  const entry = {
    id: generateId('wish'),
    brand: String(input.brand || '').trim() || t('common.unlabeledBrand'),
    name: String(input.name || '').trim() || t('common.unnamedInk'),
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

export function getSameFamilyOwnedInks(familyId, targetHex = null) {
  const matched = state.inks.filter((ink) => ink.family === familyId);
  const enriched = matched.map((ink) => {
    const distance = targetHex ? colorDistance(targetHex, ink.hex) : 999;
    const similarityKey = distance < 65 ? 'hold.simVeryClose' : distance < 120 ? 'hold.simClose' : '';
    return {
      ...ink,
      remainingMl: round2(Number(ink.remainingMl) || 0),
      distance,
      similarityKey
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
  if (!item) return { ok: false, error: t('err.holdNotFound') };

  const status = getCooldownStatus(item);
  if (!status.isReady) {
    return {
      ok: false,
      error: t('err.holdNotReady', { days: COOLDOWN_DAYS, rem: status.remainingDays })
    };
  }

  const now = Date.now();
  const capacityMl = Math.max(1, round2(Number(extra.capacityMl) || 30));
  const newInk = {
    id: generateId('ink'),
    brand: item.brand,
    name: item.name,
    family: item.family,
    hex: item.hex,
    capacityMl,
    remainingMl: capacityMl,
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
      inks: incomingData.inks || [],
      pens: incomingData.pens || [],
      papers: incomingData.papers || [],
      inkingLogs: incomingData.inkingLogs || [],
      wishlist: incomingData.wishlist || [],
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
