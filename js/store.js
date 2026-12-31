// Pure Application State Store & Domain Logic (Separated from UI)
import {
  ACHIEVEMENT_DIFFICULTIES,
  ACHIEVEMENT_METRICS,
  COOLDOWN_DAYS,
  COOLDOWN_MS,
  DEFAULT_INK_COLORS,
  DEFAULT_INK_TRAITS,
  DEFAULT_PAPER_LAYOUTS,
  DEFAULT_PAPER_MATERIALS,
  DEFAULT_PAPER_SIZES,
  createSampleData
} from './constants.js';
import {
  cloneInkColors,
  cloneInkTraits,
  clonePaperTags,
  createEmptyState,
  generateId,
  loadState,
  mergeState,
  saveState,
  serializeBackup
} from './storage.js';
import { colorDistance, normalizeHex } from './colorExtractor.js';
import {
  getFamilyLabel,
  getInkTraitLabel,
  getPaperLayoutLabel,
  getPaperSizeLabel,
  getPaperTypeLabel,
  t
} from './i18n.js';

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

function computeMetricValue(st, metric) {
  const logs = st.consumptionLogs || [];
  const archived = st.archivedItems || [];
  if (metric === 'ink_ml') {
    const raw = logs.filter((l) => l.category === 'ink').reduce((s, l) => s + (Number(l.delta) || 0), 0);
    return Math.max(0, round2(raw));
  }
  if (metric === 'paper_sheets') {
    const raw = logs.filter((l) => l.category === 'paper').reduce((s, l) => s + (Number(l.delta) || 0), 0);
    return Math.max(0, Math.round(raw));
  }
  if (metric === 'finished_inks') {
    return archived.filter((a) => a.category === 'ink').length;
  }
  if (metric === 'finished_papers') {
    return archived.filter((a) => a.category === 'paper').length;
  }
  if (metric === 'extinguished') {
    return Math.max(0, Number(st.stats?.extinguishedCount) || 0);
  }
  return 0;
}

function syncCustomAchievementDates(st) {
  const list = st.customAchievements || [];
  if (list.length === 0) return st;
  let changed = false;
  const isoNow = new Date().toISOString();
  const next = list.map((ach) => {
    const current = computeMetricValue(st, ach.metric);
    const unlocked = current >= ach.target;
    if (unlocked && !ach.achievedAt) {
      changed = true;
      return { ...ach, achievedAt: isoNow };
    }
    return ach;
  });
  return changed ? { ...st, customAchievements: next } : st;
}

function persistAndNotify() {
  state = syncCustomAchievementDates(state);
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

function cleanTraitsInput(rawTraits) {
  if (!Array.isArray(rawTraits)) return [];
  const valid = new Set((state.inkTraits || []).map((tr) => tr.id));
  const seen = new Set();
  const out = [];
  for (const id of rawTraits) {
    if (typeof id === 'string' && valid.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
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
    family: input.family || 'other',
    traits: cleanTraitsInput(input.traits),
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
      traits: patch.traits !== undefined ? cleanTraitsInput(patch.traits) : (ink.traits || []),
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

export function archiveFinishedInk(id) {
  const ink = state.inks.find((i) => i.id === id);
  if (!ink) return null;

  const now = Date.now();
  const archived = {
    id: ink.id, // Preserve original id so cumulative consumptionLogs stay linked!
    category: 'ink',
    brand: ink.brand,
    name: ink.name,
    family: ink.family,
    traits: Array.isArray(ink.traits) ? [...ink.traits] : [],
    hex: ink.hex,
    capacityMl: ink.capacityMl,
    archivedAt: new Date(now).toISOString()
  };

  state = {
    ...state,
    inks: state.inks.filter((i) => i.id !== id),
    pens: (state.pens || []).map((p) =>
      p.currentInkId === id ? { ...p, currentInkId: null, updatedAt: now } : p
    ),
    archivedItems: [archived, ...(state.archivedItems || []).filter((a) => a.id !== id)]
  };
  persistAndNotify();
  return archived;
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

/* ---------- Pens CRUD & Inking with Automatic Capacity Deduction & Usage Logging ---------- */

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
  const isoNow = new Date(now).toISOString();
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

  const actualDeducted = deductFromInk ? round2(Math.min(ink.remainingMl, requestedAmount)) : 0;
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

  const penDisplay = formatPenDisplayName(targetPen);
  const inkDisplay = `${ink.brand} · ${ink.name}`;

  const logEntry = {
    id: generateId('log'),
    inkId: ink.id,
    penId: targetPen.id,
    penLabel: penDisplay,
    inkLabel: inkDisplay,
    inkHex: ink.hex,
    amountMl: requestedAmount,
    deducted: Boolean(deductFromInk),
    timestamp: now
  };

  let nextConsumptionLogs = state.consumptionLogs || [];
  if (deductFromInk && actualDeducted > 0) {
    const cEntry = {
      id: generateId('clog'),
      timestamp: isoNow,
      category: 'ink',
      itemId: ink.id,
      itemName: inkDisplay,
      delta: actualDeducted,
      meta: {
        pen: penDisplay,
        hex: ink.hex,
        family: ink.family
      }
    };
    nextConsumptionLogs = [cEntry, ...nextConsumptionLogs].slice(0, 1000);
  }

  state = {
    ...state,
    inks: nextInks,
    pens: nextPens,
    inkingLogs: [logEntry, ...(state.inkingLogs || [])].slice(0, 200),
    consumptionLogs: nextConsumptionLogs
  };
  persistAndNotify();

  return {
    ok: true,
    pen: targetPen,
    deductedMl: actualDeducted,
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

/* ---------- Custom Ink Color Families (inkColors) ---------- */

export function addInkColor(rawName, rawHex = '#5B6770') {
  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('colorMgr.errEmpty') };

  const list = state.inkColors || cloneInkColors(DEFAULT_INK_COLORS);
  const dup = list.some(
    (c) => getFamilyLabel(c.id, list).trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) return { ok: false, error: t('colorMgr.errDup', { name }) };

  const hex = normalizeHex(rawHex) || '#5B6770';
  const entry = { id: generateId('icolor'), name, hex };
  const tailIdx = list.findIndex((c) => c.id === 'other');
  const nextList = tailIdx !== -1
    ? [...list.slice(0, tailIdx), entry, ...list.slice(tailIdx)]
    : [...list, entry];

  state = { ...state, inkColors: nextList };
  persistAndNotify();
  return { ok: true, color: entry };
}

export function renameInkColor(id, rawName, rawHex = null) {
  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('colorMgr.errEmpty') };

  const list = state.inkColors || cloneInkColors(DEFAULT_INK_COLORS);
  const target = list.find((c) => c.id === id);
  if (!target) return { ok: false, error: t('colorMgr.errEmpty') };

  const currentLabel = getFamilyLabel(target.id, list);
  const nextHex = rawHex !== null ? (normalizeHex(rawHex) || target.hex) : target.hex;
  const labelChanged = currentLabel !== name;
  const hexChanged = nextHex !== target.hex;

  if (!labelChanged && !hexChanged) {
    return { ok: true, color: target, unchanged: true };
  }

  if (labelChanged) {
    const dup = list.some(
      (c) => c.id !== id && getFamilyLabel(c.id, list).trim().toLowerCase() === name.toLowerCase()
    );
    if (dup) return { ok: false, error: t('colorMgr.errDup', { name }) };
  }

  const nextList = list.map((c) =>
    c.id === id
      ? { ...c, name: labelChanged ? name : c.name, hex: nextHex }
      : c
  );

  state = { ...state, inkColors: nextList };
  persistAndNotify();
  return { ok: true, color: { id, name: labelChanged ? name : currentLabel, hex: nextHex } };
}

export function deleteInkColor(id) {
  const list = state.inkColors || cloneInkColors(DEFAULT_INK_COLORS);
  const target = list.find((c) => c.id === id);
  if (!target) return { ok: false, error: t('colorMgr.errEmpty') };

  if (id === 'other') {
    return { ok: false, error: t('colorMgr.errProtected', { name: getFamilyLabel('other', list) }) };
  }

  const deletedLabel = getFamilyLabel(id, list);
  const nextList = list.filter((c) => c.id !== id);
  const fallbackLabel = getFamilyLabel('other', nextList);

  let movedInks = 0;
  const nextInks = (state.inks || []).map((ink) => {
    if (ink.family === id) {
      movedInks += 1;
      return { ...ink, family: 'other', updatedAt: Date.now() };
    }
    return ink;
  });

  const nextWishlist = (state.wishlist || []).map((w) =>
    w.family === id ? { ...w, family: 'other' } : w
  );

  const nextArchived = (state.archivedItems || []).map((a) =>
    a.category === 'ink' && a.family === id ? { ...a, family: 'other' } : a
  );

  state = {
    ...state,
    inkColors: nextList,
    inks: nextInks,
    wishlist: nextWishlist,
    archivedItems: nextArchived
  };
  persistAndNotify();
  return { ok: true, deletedLabel, fallbackLabel, movedCount: movedInks };
}

/* ---------- Custom Ink Traits (inkTraits) ---------- */

export function addInkTrait(rawName) {
  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('traitMgr.errEmpty') };

  const list = Array.isArray(state.inkTraits) ? state.inkTraits : cloneInkTraits(DEFAULT_INK_TRAITS);
  const dup = list.some(
    (tr) => getInkTraitLabel(tr.id, list).trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) return { ok: false, error: t('traitMgr.errDup', { name }) };

  const entry = { id: generateId('itrait'), name };
  state = { ...state, inkTraits: [...list, entry] };
  persistAndNotify();
  return { ok: true, trait: entry };
}

export function renameInkTrait(id, rawName) {
  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('traitMgr.errEmpty') };

  const list = Array.isArray(state.inkTraits) ? state.inkTraits : [];
  const target = list.find((tr) => tr.id === id);
  if (!target) return { ok: false, error: t('traitMgr.errEmpty') };

  const currentLabel = getInkTraitLabel(target.id, list);
  if (currentLabel === name) return { ok: true, trait: target, unchanged: true };

  const dup = list.some(
    (tr) => tr.id !== id && getInkTraitLabel(tr.id, list).trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) return { ok: false, error: t('traitMgr.errDup', { name }) };

  const nextList = list.map((tr) => (tr.id === id ? { ...tr, name } : tr));
  state = { ...state, inkTraits: nextList };
  persistAndNotify();
  return { ok: true, trait: { id, name } };
}

export function deleteInkTrait(id) {
  const list = Array.isArray(state.inkTraits) ? state.inkTraits : [];
  const target = list.find((tr) => tr.id === id);
  if (!target) return { ok: false, error: t('traitMgr.errEmpty') };

  const deletedLabel = getInkTraitLabel(id, list);
  const nextList = list.filter((tr) => tr.id !== id);

  let removedCount = 0;
  const nextInks = (state.inks || []).map((ink) => {
    if (Array.isArray(ink.traits) && ink.traits.includes(id)) {
      removedCount += 1;
      return { ...ink, traits: ink.traits.filter((tid) => tid !== id), updatedAt: Date.now() };
    }
    return ink;
  });

  const nextWishlist = (state.wishlist || []).map((w) =>
    Array.isArray(w.traits) && w.traits.includes(id)
      ? { ...w, traits: w.traits.filter((tid) => tid !== id) }
      : w
  );

  const nextArchived = (state.archivedItems || []).map((a) =>
    a.category === 'ink' && Array.isArray(a.traits) && a.traits.includes(id)
      ? { ...a, traits: a.traits.filter((tid) => tid !== id) }
      : a
  );

  state = {
    ...state,
    inkTraits: nextList,
    inks: nextInks,
    wishlist: nextWishlist,
    archivedItems: nextArchived
  };
  persistAndNotify();
  return { ok: true, deletedLabel, removedCount };
}

export function restoreDefaultInkTraits() {
  const current = Array.isArray(state.inkTraits) ? state.inkTraits : [];
  const existingIds = new Set(current.map((tr) => tr.id));
  const missing = DEFAULT_INK_TRAITS.filter((d) => !existingIds.has(d.id)).map((d) => ({ ...d }));
  if (missing.length === 0) return { ok: true, added: 0 };
  state = {
    ...state,
    inkTraits: [...missing, ...current]
  };
  persistAndNotify();
  return { ok: true, added: missing.length };
}

/* ---------- Custom Paper Categories (Layouts, Materials, Sizes) ---------- */

const PAPER_TAG_DIM_MAP = {
  layout: {
    stateKey: 'paperLayouts',
    paperField: 'layout',
    prefix: 'playout',
    keepAtEnd: null,
    getLabel: (id, list) => getPaperLayoutLabel(id, list)
  },
  material: {
    stateKey: 'paperMaterials',
    paperField: 'paperType',
    prefix: 'pmat',
    keepAtEnd: null,
    getLabel: (id, list) => getPaperTypeLabel(id, list)
  },
  size: {
    stateKey: 'paperSizes',
    paperField: 'size',
    prefix: 'psize',
    keepAtEnd: 'custom',
    getLabel: (id, list) => getPaperSizeLabel(id, '', true, list)
  }
};

export function getPaperTagFallback(dimension, excludeId = null) {
  const cfg = PAPER_TAG_DIM_MAP[dimension];
  if (!cfg) return null;
  const list = state[cfg.stateKey] || [];
  const remaining = excludeId ? list.filter((item) => item.id !== excludeId) : list;
  if (remaining.length === 0) return null;
  if (cfg.keepAtEnd) {
    const tail = remaining.find((item) => item.id === cfg.keepAtEnd);
    if (tail) return tail;
  }
  return remaining[remaining.length - 1];
}

export function addPaperTag(dimension, rawName) {
  const cfg = PAPER_TAG_DIM_MAP[dimension];
  if (!cfg) return { ok: false, error: t('paperMgr.errEmpty') };

  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('paperMgr.errEmpty') };

  const list = state[cfg.stateKey] || [];
  const dup = list.some(
    (item) => cfg.getLabel(item.id, list).trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) return { ok: false, error: t('paperMgr.errDup', { name }) };

  const entry = { id: generateId(cfg.prefix), name };
  let nextList;
  if (cfg.keepAtEnd) {
    const tailIdx = list.findIndex((item) => item.id === cfg.keepAtEnd);
    nextList = tailIdx !== -1
      ? [...list.slice(0, tailIdx), entry, ...list.slice(tailIdx)]
      : [...list, entry];
  } else {
    nextList = [...list, entry];
  }

  state = { ...state, [cfg.stateKey]: nextList };
  persistAndNotify();
  return { ok: true, tag: entry };
}

export function renamePaperTag(dimension, id, rawName) {
  const cfg = PAPER_TAG_DIM_MAP[dimension];
  if (!cfg) return { ok: false, error: t('paperMgr.errEmpty') };

  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return { ok: false, error: t('paperMgr.errEmpty') };

  const list = state[cfg.stateKey] || [];
  const target = list.find((item) => item.id === id);
  if (!target) return { ok: false, error: t('paperMgr.errEmpty') };

  const currentLabel = cfg.getLabel(target.id, list);
  if (currentLabel === name) return { ok: true, tag: target, unchanged: true };

  const dup = list.some(
    (item) => item.id !== id && cfg.getLabel(item.id, list).trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) return { ok: false, error: t('paperMgr.errDup', { name }) };

  const nextList = list.map((item) => (item.id === id ? { ...item, name } : item));
  state = { ...state, [cfg.stateKey]: nextList };
  persistAndNotify();
  return { ok: true, tag: { id, name } };
}

export function deletePaperTag(dimension, id) {
  const cfg = PAPER_TAG_DIM_MAP[dimension];
  if (!cfg) return { ok: false, error: t('paperMgr.errLastOne') };

  const list = state[cfg.stateKey] || [];
  const target = list.find((item) => item.id === id);
  if (!target) return { ok: false, error: t('paperMgr.errLastOne') };

  if (cfg.keepAtEnd && id === cfg.keepAtEnd) {
    return {
      ok: false,
      error: t('paperMgr.errProtected', { name: cfg.getLabel(id, list) })
    };
  }
  if (list.length <= 1) {
    return { ok: false, error: t('paperMgr.errLastOne') };
  }

  const deletedLabel = cfg.getLabel(id, list);
  const nextList = list.filter((item) => item.id !== id);
  const fallback = getPaperTagFallback(dimension, id) || nextList[nextList.length - 1];
  const fallbackId = fallback.id;
  const fallbackLabel = cfg.getLabel(fallbackId, nextList);

  let movedCount = 0;
  const nextPapers = (state.papers || []).map((paper) => {
    if (paper[cfg.paperField] === id) {
      movedCount += 1;
      const patched = { ...paper, [cfg.paperField]: fallbackId, updatedAt: Date.now() };
      if (dimension === 'size' && fallbackId !== 'custom') {
        patched.customSize = '';
      }
      return patched;
    }
    return paper;
  });

  const nextArchived = (state.archivedItems || []).map((item) => {
    if (item.category === 'paper' && item[cfg.paperField] === id) {
      return { ...item, [cfg.paperField]: fallbackId };
    }
    return item;
  });

  state = {
    ...state,
    [cfg.stateKey]: nextList,
    papers: nextPapers,
    archivedItems: nextArchived
  };
  persistAndNotify();
  return { ok: true, deletedLabel, fallbackId, fallbackLabel, movedCount };
}

/* ---------- Papers CRUD (with Custom Size/Layout/Material, Anti-Misclick Archive & Usage Logging) ---------- */

export function addPaper(input) {
  const name = String(input.name || '').trim();
  if (!name) return null;

  const totalSheets = Math.max(1, Math.min(10000, Math.round(Number(input.totalSheets) || 50)));
  const rawRem = input.remainingSheets !== undefined ? Math.round(Number(input.remainingSheets)) : totalSheets;
  const remainingSheets = Number.isFinite(rawRem)
    ? Math.max(0, Math.min(totalSheets, rawRem))
    : totalSheets;
  const now = Date.now();

  const sizeList = state.paperSizes || clonePaperTags(DEFAULT_PAPER_SIZES);
  const layoutList = state.paperLayouts || clonePaperTags(DEFAULT_PAPER_LAYOUTS);
  const materialList = state.paperMaterials || clonePaperTags(DEFAULT_PAPER_MATERIALS);

  const validSizes = new Set(sizeList.map((x) => x.id));
  const validLayouts = new Set(layoutList.map((x) => x.id));
  const validMaterials = new Set(materialList.map((x) => x.id));

  const size = validSizes.has(input.size)
    ? input.size
    : (validSizes.has('A5') ? 'A5' : sizeList[0].id);
  const customSize = size === 'custom' ? String(input.customSize || '').trim().slice(0, 40) : '';
  const layout = validLayouts.has(input.layout) ? input.layout : layoutList[0].id;
  const paperType = validMaterials.has(input.paperType) ? input.paperType : materialList[0].id;

  const entry = {
    id: generateId('paper'),
    name: name.slice(0, 120),
    size,
    customSize,
    layout,
    paperType,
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
  const validSizes = new Set((state.paperSizes || []).map((x) => x.id));
  const validLayouts = new Set((state.paperLayouts || []).map((x) => x.id));
  const validMaterials = new Set((state.paperMaterials || []).map((x) => x.id));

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

    const nextSize = patch.size !== undefined && validSizes.has(patch.size) ? patch.size : paper.size;
    const nextCustomSize = nextSize === 'custom'
      ? (patch.customSize !== undefined ? String(patch.customSize).trim().slice(0, 40) : (paper.customSize || ''))
      : '';

    updated = {
      ...paper,
      name: patch.name !== undefined ? (String(patch.name).trim().slice(0, 120) || paper.name) : paper.name,
      size: nextSize,
      customSize: nextCustomSize,
      layout: patch.layout !== undefined && validLayouts.has(patch.layout) ? patch.layout : paper.layout,
      paperType: patch.paperType !== undefined && validMaterials.has(patch.paperType) ? patch.paperType : paper.paperType,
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

/**
 * Adjusts remaining sheets by delta (-1 for sheet used, +1 for accidental tap undo).
 * Automatically records or offsets consumptionLogs so +1 undo does not inflate consumption totals.
 */
export function adjustPaperSheets(id, delta) {
  const paper = (state.papers || []).find((p) => p.id === id);
  if (!paper) return null;

  const nextRem = Math.max(0, Math.min(paper.totalSheets, paper.remainingSheets + delta));
  const actualSheetChange = nextRem - paper.remainingSheets; // -1 when consumed, +1 when undone
  if (actualSheetChange === 0) return paper;

  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const consumedDelta = -actualSheetChange; // +1 when consumed, -1 when undone

  let nextLogs = [...(state.consumptionLogs || [])];
  if (consumedDelta > 0) {
    nextLogs.unshift({
      id: generateId('clog'),
      timestamp: isoNow,
      category: 'paper',
      itemId: paper.id,
      itemName: paper.name,
      delta: consumedDelta,
      meta: {
        size: paper.size,
        customSize: paper.customSize || '',
        layout: paper.layout,
        paperType: paper.paperType
      }
    });
  } else {
    // Undo (+1): first cancel a recent +1 entry within 24h to keep log clean; otherwise append -1 offset
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const recentIdx = nextLogs.findIndex(
      (log) =>
        log.category === 'paper' &&
        log.itemId === paper.id &&
        log.delta === 1 &&
        Date.parse(log.timestamp) >= dayAgo
    );
    if (recentIdx !== -1) {
      nextLogs.splice(recentIdx, 1);
    } else {
      nextLogs.unshift({
        id: generateId('clog'),
        timestamp: isoNow,
        category: 'paper',
        itemId: paper.id,
        itemName: paper.name,
        delta: consumedDelta,
        meta: {
          size: paper.size,
          customSize: paper.customSize || '',
          layout: paper.layout,
          paperType: paper.paperType,
          correction: true
        }
      });
    }
  }

  let updatedPaper = null;
  const nextPapers = (state.papers || []).map((p) => {
    if (p.id !== id) return p;
    updatedPaper = { ...p, remainingSheets: nextRem, updatedAt: now };
    return updatedPaper;
  });

  state = {
    ...state,
    papers: nextPapers,
    consumptionLogs: nextLogs.slice(0, 1000)
  };
  persistAndNotify();
  return updatedPaper;
}

export function archiveFinishedPaper(id) {
  const paper = (state.papers || []).find((p) => p.id === id);
  if (!paper) return null;

  const archived = {
    id: paper.id, // Preserve original id so cumulative consumptionLogs stay linked!
    category: 'paper',
    name: paper.name,
    size: paper.size,
    customSize: paper.customSize || '',
    layout: paper.layout,
    paperType: paper.paperType,
    totalSheets: paper.totalSheets,
    archivedAt: new Date().toISOString()
  };

  state = {
    ...state,
    papers: (state.papers || []).filter((p) => p.id !== id),
    archivedItems: [archived, ...(state.archivedItems || []).filter((a) => a.id !== id)]
  };
  persistAndNotify();
  return archived;
}

export function deletePaper(id) {
  state = {
    ...state,
    papers: (state.papers || []).filter((p) => p.id !== id)
  };
  persistAndNotify();
}

/* ---------- Consumption Digest (7d / 30d), Ack Keys, & Milestone Badges ---------- */

export function getPeriodAckKey(days, now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  if (days === 30) {
    return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  // ISO-like week bucket key (Monday-based week number)
  const jan1 = new Date(y, 0, 1);
  const dayOfYear = Math.floor((d - jan1) / (24 * 60 * 60 * 1000)) + 1;
  const weekNum = Math.ceil((dayOfYear + jan1.getDay()) / 7);
  return `${y}-W${String(weekNum).padStart(2, '0')}`;
}

export function isDigestAcknowledged(days, now = Date.now()) {
  const field = days === 30 ? '30d' : '7d';
  return state.digestAck?.[field] === getPeriodAckKey(days, now);
}

export function acknowledgeDigest(days, now = Date.now()) {
  const field = days === 30 ? '30d' : '7d';
  state = {
    ...state,
    digestAck: {
      ...(state.digestAck || {}),
      [field]: getPeriodAckKey(days, now)
    }
  };
  persistAndNotify();
}

export function getConsumptionDigest(days = 7, now = Date.now()) {
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const logs = (state.consumptionLogs || []).filter((l) => Date.parse(l.timestamp) >= cutoff);

  let inkMlRaw = 0;
  let inkFills = 0;
  let paperSheetsRaw = 0;
  let specialtySheetsRaw = 0;
  const paperBySize = {};

  for (const log of logs) {
    if (log.category === 'ink') {
      inkMlRaw += Number(log.delta) || 0;
      if (log.delta > 0) inkFills++;
    } else if (log.category === 'paper') {
      const d = Number(log.delta) || 0;
      paperSheetsRaw += d;
      const sizeKey = log.meta?.size === 'custom' && log.meta?.customSize
        ? `custom:${log.meta.customSize}`
        : (log.meta?.size || 'custom');
      paperBySize[sizeKey] = (paperBySize[sizeKey] || 0) + d;
      if (log.meta?.paperType && log.meta.paperType !== 'daily') {
        specialtySheetsRaw += d;
      }
    }
  }

  // Remove any size keys whose net sum is <= 0
  const cleanPaperBySize = {};
  for (const [k, v] of Object.entries(paperBySize)) {
    if (v > 0) cleanPaperBySize[k] = v;
  }

  const archivedCount = (state.archivedItems || []).filter(
    (a) => Date.parse(a.archivedAt) >= cutoff
  ).length;

  return {
    days,
    inkMl: Math.max(0, round2(inkMlRaw)),
    inkFills,
    paperSheets: Math.max(0, Math.round(paperSheetsRaw)),
    specialtySheets: Math.max(0, Math.round(specialtySheetsRaw)),
    paperBySize: cleanPaperBySize,
    archivedCount,
    hasActivity: inkMlRaw > 0 || paperSheetsRaw > 0 || archivedCount > 0
  };
}

export function getItemConsumptionHistory(itemId) {
  const entries = (state.consumptionLogs || []).filter((l) => l.itemId === itemId);
  const netDelta = entries.reduce((sum, e) => sum + (Number(e.delta) || 0), 0);
  return {
    entries,
    netTotal: Math.max(0, round2(netDelta)),
    count: entries.length
  };
}

const DIFFICULTY_THRESHOLDS = {
  easy:   { firstInk: 1, firstPaper: 1, tenInks: 5,  hundredSheets: 50,  monthlyMl: 1.5, monthlySheets: 15, threeFinished: 2 },
  normal: { firstInk: 1, firstPaper: 1, tenInks: 10, hundredSheets: 100, monthlyMl: 3,   monthlySheets: 30, threeFinished: 3 },
  long:   { firstInk: 2, firstPaper: 2, tenInks: 20, hundredSheets: 200, monthlyMl: 6,   monthlySheets: 60, threeFinished: 6 }
};

export function setAchievementDifficulty(level) {
  if (!ACHIEVEMENT_DIFFICULTIES.includes(level)) return;
  state = { ...state, achievementDifficulty: level };
  persistAndNotify();
}

export function getMilestoneBadges(now = Date.now()) {
  const archived = state.archivedItems || [];
  const logs = state.consumptionLogs || [];
  const digest30 = getConsumptionDigest(30, now);
  const diff = ACHIEVEMENT_DIFFICULTIES.includes(state.achievementDifficulty)
    ? state.achievementDifficulty
    : 'normal';
  const th = DIFFICULTY_THRESHOLDS[diff];

  const archivedInks = archived.filter((a) => a.category === 'ink').length;
  const archivedPapers = archived.filter((a) => a.category === 'paper').length;
  const totalInkFills = logs.filter((l) => l.category === 'ink' && l.delta > 0).length;
  const totalPaperSheets = Math.max(
    0,
    logs.filter((l) => l.category === 'paper').reduce((s, l) => s + (Number(l.delta) || 0), 0)
  );

  return [
    {
      id: 'firstInk',
      icon: 'bottle',
      unlocked: archivedInks >= th.firstInk,
      params: { n: th.firstInk }
    },
    {
      id: 'firstPaper',
      icon: 'paper',
      unlocked: archivedPapers >= th.firstPaper,
      params: { n: th.firstPaper }
    },
    {
      id: 'tenInks',
      icon: 'drop',
      unlocked: totalInkFills >= th.tenInks,
      params: { n: th.tenInks }
    },
    {
      id: 'hundredSheets',
      icon: 'seal',
      unlocked: totalPaperSheets >= th.hundredSheets,
      params: { n: th.hundredSheets }
    },
    {
      id: 'monthlyMark',
      icon: 'calendar',
      unlocked: digest30.inkMl >= th.monthlyMl || digest30.paperSheets >= th.monthlySheets,
      params: { ml: th.monthlyMl, sheets: th.monthlySheets }
    },
    {
      id: 'threeFinished',
      icon: 'medal',
      unlocked: archived.length >= th.threeFinished,
      params: { n: th.threeFinished }
    }
  ];
}

/* ---------- Custom Achievements CRUD & Progress Evaluation ---------- */

export function evaluateCustomAchievement(ach) {
  const current = computeMetricValue(state, ach.metric);
  const target = Math.max(ach.metric === 'ink_ml' ? 0.1 : 1, Number(ach.target) || 1);
  const unlocked = current >= target;
  const pct = Math.max(0, Math.min(100, Math.round((current / target) * 100)));
  return {
    ...ach,
    current,
    target,
    pct,
    unlocked
  };
}

export function getEvaluatedCustomAchievements() {
  return (state.customAchievements || []).map(evaluateCustomAchievement);
}

export function addCustomAchievement({ title, metric, target }) {
  const cleanTitle = String(title || '').trim().slice(0, 80);
  if (!cleanTitle) return { ok: false, error: t('customAch.errNeedTitle') };
  const cleanMetric = ACHIEVEMENT_METRICS.includes(metric) ? metric : 'ink_ml';
  const targetNum = Number(target);
  if (!Number.isFinite(targetNum) || targetNum <= 0) {
    return { ok: false, error: t('customAch.errNeedTarget') };
  }
  const cleanTarget = cleanMetric === 'ink_ml'
    ? Math.max(0.1, round2(targetNum))
    : Math.max(1, Math.round(targetNum));

  const current = computeMetricValue(state, cleanMetric);
  const entry = {
    id: generateId('cach'),
    title: cleanTitle,
    metric: cleanMetric,
    target: cleanTarget,
    achievedAt: current >= cleanTarget ? new Date().toISOString() : null,
    createdAt: new Date().toISOString()
  };

  state = {
    ...state,
    customAchievements: [entry, ...(state.customAchievements || [])]
  };
  persistAndNotify();
  return { ok: true, achievement: entry };
}

export function updateCustomAchievement(id, { title, metric, target }) {
  const cleanTitle = String(title || '').trim().slice(0, 80);
  if (!cleanTitle) return { ok: false, error: t('customAch.errNeedTitle') };
  const cleanMetric = ACHIEVEMENT_METRICS.includes(metric) ? metric : 'ink_ml';
  const targetNum = Number(target);
  if (!Number.isFinite(targetNum) || targetNum <= 0) {
    return { ok: false, error: t('customAch.errNeedTarget') };
  }
  const cleanTarget = cleanMetric === 'ink_ml'
    ? Math.max(0.1, round2(targetNum))
    : Math.max(1, Math.round(targetNum));

  let updated = null;
  const current = computeMetricValue(state, cleanMetric);
  const next = (state.customAchievements || []).map((ach) => {
    if (ach.id !== id) return ach;
    const unlocked = current >= cleanTarget;
    updated = {
      ...ach,
      title: cleanTitle,
      metric: cleanMetric,
      target: cleanTarget,
      achievedAt: unlocked ? (ach.achievedAt || new Date().toISOString()) : null
    };
    return updated;
  });

  if (!updated) return { ok: false, error: t('customAch.errNeedTitle') };
  state = { ...state, customAchievements: next };
  persistAndNotify();
  return { ok: true, achievement: updated };
}

export function deleteCustomAchievement(id) {
  state = {
    ...state,
    customAchievements: (state.customAchievements || []).filter((a) => a.id !== id)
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
    family: input.family || 'other',
    traits: cleanTraitsInput(input.traits),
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
    traits: Array.isArray(item.traits) ? cleanTraitsInput(item.traits) : [],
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

export function recordBackupExported(now = Date.now()) {
  const iso = new Date(now).toISOString();
  state = {
    ...state,
    lastBackupAt: iso
  };
  persistAndNotify();
  return iso;
}

export function getBackupReminderStatus(now = Date.now()) {
  const hasData =
    (state.inks || []).length > 0 ||
    (state.pens || []).length > 0 ||
    (state.papers || []).length > 0 ||
    (state.wishlist || []).length > 0 ||
    (state.archivedItems || []).length > 0 ||
    (state.consumptionLogs || []).length > 0;

  const lastBackupAt = state.lastBackupAt || null;
  let daysSince = null;
  if (lastBackupAt) {
    const ms = Date.parse(lastBackupAt);
    if (!Number.isNaN(ms)) {
      daysSince = Math.max(0, Math.floor((now - ms) / (24 * 60 * 60 * 1000)));
    }
  }
  const needsReminder = (daysSince !== null && daysSince > 14) || (lastBackupAt === null && hasData);
  return {
    hasData,
    lastBackupAt,
    daysSince,
    needsReminder
  };
}

export function exportBackupJson() {
  recordBackupExported();
  return serializeBackup(state);
}

export function importBackupData(incomingData, mode = 'replace') {
  if (mode === 'merge') {
    state = mergeState(state, incomingData);
  } else {
    state = {
      inks: incomingData.inks || [],
      inkColors: incomingData.inkColors || cloneInkColors(DEFAULT_INK_COLORS),
      inkTraits: Array.isArray(incomingData.inkTraits)
        ? incomingData.inkTraits
        : cloneInkTraits(DEFAULT_INK_TRAITS),
      pens: incomingData.pens || [],
      papers: incomingData.papers || [],
      paperLayouts: incomingData.paperLayouts || clonePaperTags(DEFAULT_PAPER_LAYOUTS),
      paperMaterials: incomingData.paperMaterials || clonePaperTags(DEFAULT_PAPER_MATERIALS),
      paperSizes: incomingData.paperSizes || clonePaperTags(DEFAULT_PAPER_SIZES),
      inkingLogs: incomingData.inkingLogs || [],
      consumptionLogs: incomingData.consumptionLogs || [],
      archivedItems: incomingData.archivedItems || [],
      customAchievements: incomingData.customAchievements || [],
      achievementDifficulty: incomingData.achievementDifficulty || 'normal',
      digestAck: incomingData.digestAck || {},
      lastBackupAt: incomingData.lastBackupAt || null,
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
    inkColors: cloneInkColors(DEFAULT_INK_COLORS),
    inkTraits: cloneInkTraits(DEFAULT_INK_TRAITS),
    paperLayouts: clonePaperTags(DEFAULT_PAPER_LAYOUTS),
    paperMaterials: clonePaperTags(DEFAULT_PAPER_MATERIALS),
    paperSizes: clonePaperTags(DEFAULT_PAPER_SIZES),
    customAchievements: [],
    achievementDifficulty: 'normal',
    updatedAt: Date.now()
  };
  persistAndNotify();
}

export function clearAllData() {
  state = createEmptyState();
  persistAndNotify();
}
