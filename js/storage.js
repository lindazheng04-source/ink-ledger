// Pure Storage & JSON Backup Serialization / Validation Module (Backwards-compatible with v1-v6)
import {
  STORAGE_KEY,
  BACKUP_VERSION,
  ACHIEVEMENT_DIFFICULTIES,
  ACHIEVEMENT_METRICS,
  DEFAULT_INK_COLORS,
  DEFAULT_INK_TRAITS,
  DEFAULT_PAPER_LAYOUTS,
  DEFAULT_PAPER_MATERIALS,
  DEFAULT_PAPER_SIZES,
  COOLDOWN_MS
} from './constants.js';
import { normalizeHex } from './colorExtractor.js';
import { t } from './i18n.js';

const VALID_DIFFICULTIES = new Set(ACHIEVEMENT_DIFFICULTIES);
const VALID_METRICS = new Set(ACHIEVEMENT_METRICS);

function round2(n) {
  return Math.round(n * 100) / 100;
}

function toIsoTimestamp(val) {
  if (typeof val === 'string' && !Number.isNaN(Date.parse(val))) {
    return new Date(val).toISOString();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

export function cloneInkColors(list) {
  return list.map((item) => ({
    id: item.id,
    name: item.name ?? null,
    hex: normalizeHex(item.hex || item.dot) || '#7D7870'
  }));
}

export function sanitizeInkColorList(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return cloneInkColors(DEFAULT_INK_COLORS);
  }

  const defaultMap = new Map(DEFAULT_INK_COLORS.map((c) => [c.id, c]));
  const seen = new Set();
  const regular = [];
  let otherEntry = null;

  for (const raw of rawList) {
    let id = '';
    let name = null;
    let hex = '#5B6770';

    if (typeof raw === 'string') {
      const trimmed = raw.trim().slice(0, 30);
      if (!trimmed) continue;
      id = trimmed;
      name = defaultMap.has(trimmed) ? null : trimmed;
      hex = defaultMap.get(trimmed)?.hex || '#5B6770';
    } else if (raw && typeof raw === 'object') {
      id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 50) : '';
      const rawName = typeof raw.name === 'string'
        ? raw.name.trim().slice(0, 30)
        : (typeof raw.label === 'string' ? raw.label.trim().slice(0, 30) : '');
      if (!id && rawName) id = rawName;
      if (!id) continue;
      name = rawName || (defaultMap.has(id) ? null : id);
      hex = normalizeHex(raw.hex || raw.dot) || defaultMap.get(id)?.hex || '#5B6770';
    } else {
      continue;
    }

    if (seen.has(id)) continue;
    seen.add(id);

    const entry = { id, name, hex };
    if (id === 'other') {
      otherEntry = entry;
    } else {
      regular.push(entry);
    }
  }

  if (regular.length === 0 && !otherEntry) {
    return cloneInkColors(DEFAULT_INK_COLORS);
  }

  regular.push(otherEntry || { id: 'other', name: null, hex: '#7D7870' });
  return regular;
}

export function mergeInkColorLists(currentList, incomingList) {
  const seen = new Set(currentList.map((item) => item.id));
  const merged = cloneInkColors(currentList);

  for (const inc of incomingList || []) {
    if (!inc || !inc.id || seen.has(inc.id)) continue;
    const entry = {
      id: inc.id,
      name: inc.name ?? null,
      hex: normalizeHex(inc.hex || inc.dot) || '#5B6770'
    };
    const tailIdx = merged.findIndex((x) => x.id === 'other');
    if (tailIdx !== -1) {
      merged.splice(tailIdx, 0, entry);
    } else {
      merged.push(entry);
    }
    seen.add(inc.id);
  }

  return merged;
}

export function clonePaperTags(list) {
  return list.map((item) => ({ id: item.id, name: item.name ?? null }));
}

export function sanitizePaperTagList(rawList, defaults, keepIdAtEnd = null) {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return clonePaperTags(defaults);
  }

  const defaultIdSet = new Set(defaults.map((d) => d.id));
  const seen = new Set();
  const regular = [];
  let tailEntry = null;

  for (const raw of rawList) {
    let id = '';
    let name = null;

    if (typeof raw === 'string') {
      const trimmed = raw.trim().slice(0, 30);
      if (!trimmed) continue;
      id = trimmed;
      name = defaultIdSet.has(trimmed) ? null : trimmed;
    } else if (raw && typeof raw === 'object') {
      id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 50) : '';
      const rawName = typeof raw.name === 'string'
        ? raw.name.trim().slice(0, 30)
        : (typeof raw.label === 'string' ? raw.label.trim().slice(0, 30) : '');
      if (!id && rawName) id = rawName;
      if (!id) continue;
      name = rawName || (defaultIdSet.has(id) ? null : id);
    } else {
      continue;
    }

    if (seen.has(id)) continue;
    seen.add(id);

    const entry = { id, name };
    if (keepIdAtEnd && id === keepIdAtEnd) {
      tailEntry = entry;
    } else {
      regular.push(entry);
    }
  }

  if (regular.length === 0 && !tailEntry) {
    return clonePaperTags(defaults);
  }

  if (keepIdAtEnd) {
    regular.push(tailEntry || { id: keepIdAtEnd, name: null });
  }

  return regular;
}

export function mergePaperTagLists(currentList, incomingList, keepIdAtEnd = null) {
  const seen = new Set(currentList.map((item) => item.id));
  const merged = currentList.map((item) => ({ id: item.id, name: item.name ?? null }));

  for (const inc of incomingList || []) {
    if (!inc || !inc.id || seen.has(inc.id)) continue;
    const entry = { id: inc.id, name: inc.name ?? null };
    if (keepIdAtEnd) {
      const tailIdx = merged.findIndex((x) => x.id === keepIdAtEnd);
      if (tailIdx !== -1) {
        merged.splice(tailIdx, 0, entry);
      } else {
        merged.push(entry);
      }
    } else {
      merged.push(entry);
    }
    seen.add(inc.id);
  }

  return merged;
}

function sanitizeCustomAchievement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || raw.name || '').trim().slice(0, 80);
  if (!title) return null;
  const metric = VALID_METRICS.has(raw.metric) ? raw.metric : 'ink_ml';
  const targetNum = Number(raw.target);
  if (!Number.isFinite(targetNum) || targetNum <= 0) return null;
  const target = metric === 'ink_ml' ? Math.max(0.1, round2(targetNum)) : Math.max(1, Math.round(targetNum));

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('cach'),
    title,
    metric,
    target,
    achievedAt: typeof raw.achievedAt === 'string' && !Number.isNaN(Date.parse(raw.achievedAt))
      ? new Date(raw.achievedAt).toISOString()
      : null,
    createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
      ? new Date(raw.createdAt).toISOString()
      : new Date().toISOString()
  };
}

export function cloneInkTraits(list) {
  return list.map((item) => ({ id: item.id, name: item.name ?? null }));
}

export function sanitizeInkTraitList(rawList) {
  if (!Array.isArray(rawList)) {
    return cloneInkTraits(DEFAULT_INK_TRAITS);
  }
  const defaultIdSet = new Set(DEFAULT_INK_TRAITS.map((d) => d.id));
  const seen = new Set();
  const out = [];

  for (const raw of rawList) {
    let id = '';
    let name = null;
    if (typeof raw === 'string') {
      const trimmed = raw.trim().slice(0, 30);
      if (!trimmed) continue;
      id = trimmed;
      name = defaultIdSet.has(trimmed) ? null : trimmed;
    } else if (raw && typeof raw === 'object') {
      id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 50) : '';
      const rawName = typeof raw.name === 'string'
        ? raw.name.trim().slice(0, 30)
        : (typeof raw.label === 'string' ? raw.label.trim().slice(0, 30) : '');
      if (!id && rawName) id = rawName;
      if (!id) continue;
      name = rawName || (defaultIdSet.has(id) ? null : id);
    } else {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

export function mergeInkTraitLists(currentList, incomingList) {
  const seen = new Set(currentList.map((tItem) => tItem.id));
  const merged = cloneInkTraits(currentList);
  for (const inc of incomingList || []) {
    if (!inc || !inc.id || seen.has(inc.id)) continue;
    merged.push({ id: inc.id, name: inc.name ?? null });
    seen.add(inc.id);
  }
  return merged;
}

function sanitizeTraitsArray(rawTraits, validTraitIds) {
  if (!Array.isArray(rawTraits)) return [];
  const seen = new Set();
  const out = [];
  for (const id of rawTraits) {
    if (typeof id !== 'string') continue;
    const clean = id.trim();
    if (!clean || seen.has(clean) || !validTraitIds.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function createEmptyState() {
  return {
    inks: [],
    inkColors: cloneInkColors(DEFAULT_INK_COLORS),
    inkTraits: cloneInkTraits(DEFAULT_INK_TRAITS),
    pens: [],
    inkingLogs: [],
    papers: [],
    paperLayouts: clonePaperTags(DEFAULT_PAPER_LAYOUTS),
    paperMaterials: clonePaperTags(DEFAULT_PAPER_MATERIALS),
    paperSizes: clonePaperTags(DEFAULT_PAPER_SIZES),
    wishlist: [],
    consumptionLogs: [],
    archivedItems: [],
    customAchievements: [],
    achievementDifficulty: 'normal',
    digestAck: {},
    lastBackupAt: null,
    stats: {
      extinguishedCount: 0
    },
    updatedAt: null
  };
}

function sanitizeInk(raw, validFamilyIds, validTraitIds) {
  if (!raw || typeof raw !== 'object') return null;
  const brand = String(raw.brand || '').trim();
  const name = String(raw.name || '').trim();
  if (!brand && !name) return null;

  const capacityNum = Number(raw.capacityMl);
  const capacityMl = Number.isFinite(capacityNum) && capacityNum > 0
    ? Math.min(1000, round2(capacityNum))
    : 30;

  let remainingMl;
  if (raw.remainingMl !== undefined && Number.isFinite(Number(raw.remainingMl))) {
    remainingMl = Math.max(0, Math.min(capacityMl, round2(Number(raw.remainingMl))));
  } else {
    const pctNum = Number(raw.remainingPct);
    const pct = Number.isFinite(pctNum) ? Math.max(0, Math.min(100, pctNum)) : 100;
    remainingMl = round2((capacityMl * pct) / 100);
  }

  const remainingPct = capacityMl > 0
    ? Math.max(0, Math.min(100, Math.round((remainingMl / capacityMl) * 100)))
    : 0;

  const now = Date.now();

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('ink'),
    brand: brand || t('common.unlabeledBrand'),
    name: name || t('common.unnamedInk'),
    family: validFamilyIds.has(raw.family) ? raw.family : 'other',
    traits: sanitizeTraitsArray(raw.traits, validTraitIds),
    hex: normalizeHex(raw.hex) || '#2F3E4E',
    capacityMl,
    remainingMl,
    remainingPct,
    isInked: Boolean(raw.isInked),
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) : '',
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now
  };
}

function sanitizePen(raw, validInkIds) {
  if (!raw || typeof raw !== 'object') return null;
  const brand = String(raw.brand || '').trim();
  const name = String(raw.name || '').trim();
  if (!brand && !name) return null;

  const fillNum = Number(raw.fillCapacityMl);
  const fillCapacityMl = Number.isFinite(fillNum) && fillNum > 0
    ? Math.min(20, Math.max(0.05, round2(fillNum)))
    : 0.8;

  const now = Date.now();
  const currentInkId = typeof raw.currentInkId === 'string' && validInkIds.has(raw.currentInkId)
    ? raw.currentInkId
    : null;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('pen'),
    brand,
    name: name || brand,
    nib: typeof raw.nib === 'string' ? raw.nib.trim().slice(0, 30) : '',
    fillCapacityMl,
    currentInkId,
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 300) : '',
    lastInkedAt: Number.isFinite(Number(raw.lastInkedAt)) ? Number(raw.lastInkedAt) : null,
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now
  };
}

function sanitizeInkingLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const amountNum = Number(raw.amountMl);
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('log'),
    inkId: typeof raw.inkId === 'string' ? raw.inkId : '',
    penId: typeof raw.penId === 'string' ? raw.penId : '',
    penLabel: String(raw.penLabel || t('common.unnamedPen')).trim().slice(0, 120),
    inkLabel: String(raw.inkLabel || t('common.unnamedInk')).trim().slice(0, 120),
    inkHex: normalizeHex(raw.inkHex) || '#2F3E4E',
    amountMl: Number.isFinite(amountNum) && amountNum >= 0 ? round2(amountNum) : 0,
    deducted: raw.deducted !== false,
    timestamp: Number.isFinite(Number(raw.timestamp)) ? Number(raw.timestamp) : Date.now()
  };
}

function resolveFallbackId(list, preferred) {
  if (preferred && list.some((item) => item.id === preferred)) return preferred;
  return list[list.length - 1]?.id || preferred;
}

function sanitizePaper(raw, tagCtx) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim();
  if (!name) return null;

  const totalNum = Math.round(Number(raw.totalSheets));
  const totalSheets = Number.isFinite(totalNum) && totalNum > 0
    ? Math.min(10000, totalNum)
    : 50;

  const remNum = raw.remainingSheets !== undefined ? Math.round(Number(raw.remainingSheets)) : totalSheets;
  const remainingSheets = Number.isFinite(remNum)
    ? Math.max(0, Math.min(totalSheets, remNum))
    : totalSheets;

  const size = tagCtx.sizeIds.has(raw.size) ? raw.size : tagCtx.fallbackSize;
  const customSize = typeof raw.customSize === 'string' ? raw.customSize.trim().slice(0, 40) : '';
  const layout = tagCtx.layoutIds.has(raw.layout) ? raw.layout : tagCtx.fallbackLayout;
  const paperType = tagCtx.materialIds.has(raw.paperType) ? raw.paperType : tagCtx.fallbackMaterial;

  const now = Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('paper'),
    name: name.slice(0, 120),
    size,
    customSize,
    layout,
    paperType,
    totalSheets,
    remainingSheets,
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now
  };
}

function sanitizeWishlistItem(raw, validFamilyIds, validTraitIds) {
  if (!raw || typeof raw !== 'object') return null;
  const brand = String(raw.brand || '').trim();
  const name = String(raw.name || '').trim();
  if (!brand && !name) return null;

  const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();
  const cooldownEndsAt = Number.isFinite(Number(raw.cooldownEndsAt))
    ? Number(raw.cooldownEndsAt)
    : createdAt + COOLDOWN_MS;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('wish'),
    brand: brand || t('common.unlabeledBrand'),
    name: name || t('common.unnamedInk'),
    family: validFamilyIds.has(raw.family) ? raw.family : 'other',
    traits: sanitizeTraitsArray(raw.traits, validTraitIds),
    hex: normalizeHex(raw.hex) || '#2F3E4E',
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) : '',
    createdAt,
    cooldownEndsAt
  };
}

function sanitizeConsumptionLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const category = raw.category === 'ink' || raw.category === 'paper' ? raw.category : null;
  if (!category) return null;

  const deltaNum = Number(raw.delta);
  if (!Number.isFinite(deltaNum) || deltaNum === 0) return null;

  const meta = raw.meta && typeof raw.meta === 'object' ? { ...raw.meta } : {};
  if (meta.hex) meta.hex = normalizeHex(meta.hex) || '#2F3E4E';

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('clog'),
    timestamp: toIsoTimestamp(raw.timestamp),
    category,
    itemId: typeof raw.itemId === 'string' ? raw.itemId : '',
    itemName: String(raw.itemName || '').trim().slice(0, 140) || (category === 'ink' ? t('common.unnamedInk') : t('common.unnamedPaper')),
    delta: category === 'ink' ? round2(deltaNum) : Math.round(deltaNum),
    meta
  };
}

function sanitizeArchivedItem(raw, tagCtx, validFamilyIds, validTraitIds) {
  if (!raw || typeof raw !== 'object') return null;
  const category = raw.category === 'ink' || raw.category === 'paper' ? raw.category : null;
  if (!category) return null;

  if (category === 'ink') {
    const name = String(raw.name || '').trim();
    if (!name) return null;
    const cap = Number(raw.capacityMl);
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('arch-ink'),
      category: 'ink',
      brand: String(raw.brand || '').trim() || t('common.unlabeledBrand'),
      name: name.slice(0, 120),
      family: validFamilyIds.has(raw.family) ? raw.family : 'other',
      traits: sanitizeTraitsArray(raw.traits, validTraitIds),
      hex: normalizeHex(raw.hex) || '#2F3E4E',
      capacityMl: Number.isFinite(cap) && cap > 0 ? round2(cap) : 30,
      archivedAt: toIsoTimestamp(raw.archivedAt)
    };
  }

  const name = String(raw.name || '').trim();
  if (!name) return null;
  const total = Math.round(Number(raw.totalSheets));
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('arch-paper'),
    category: 'paper',
    name: name.slice(0, 120),
    size: tagCtx.sizeIds.has(raw.size) ? raw.size : tagCtx.fallbackSize,
    customSize: typeof raw.customSize === 'string' ? raw.customSize.trim().slice(0, 40) : '',
    layout: tagCtx.layoutIds.has(raw.layout) ? raw.layout : tagCtx.fallbackLayout,
    paperType: tagCtx.materialIds.has(raw.paperType) ? raw.paperType : tagCtx.fallbackMaterial,
    totalSheets: Number.isFinite(total) && total > 0 ? total : 50,
    archivedAt: toIsoTimestamp(raw.archivedAt)
  };
}

function sanitizeDigestAck(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  if (typeof raw['7d'] === 'string') out['7d'] = raw['7d'];
  if (typeof raw['30d'] === 'string') out['30d'] = raw['30d'];
  return out;
}

export function generateId(prefix = 'item') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadState() {
  try {
    const rawText = localStorage.getItem(STORAGE_KEY);
    if (!rawText) return createEmptyState();
    const parsed = JSON.parse(rawText);
    return normalizeStateObject(parsed);
  } catch (err) {
    console.warn('[storage] Failed to load state from localStorage:', err);
    return createEmptyState();
  }
}

export function saveState(state) {
  const payload = {
    inks: state.inks,
    inkColors: state.inkColors || cloneInkColors(DEFAULT_INK_COLORS),
    inkTraits: Array.isArray(state.inkTraits) ? state.inkTraits : cloneInkTraits(DEFAULT_INK_TRAITS),
    pens: state.pens || [],
    inkingLogs: (state.inkingLogs || []).slice(0, 200),
    papers: state.papers || [],
    paperLayouts: state.paperLayouts || clonePaperTags(DEFAULT_PAPER_LAYOUTS),
    paperMaterials: state.paperMaterials || clonePaperTags(DEFAULT_PAPER_MATERIALS),
    paperSizes: state.paperSizes || clonePaperTags(DEFAULT_PAPER_SIZES),
    wishlist: state.wishlist,
    consumptionLogs: (state.consumptionLogs || []).slice(0, 1000),
    archivedItems: state.archivedItems || [],
    customAchievements: state.customAchievements || [],
    achievementDifficulty: VALID_DIFFICULTIES.has(state.achievementDifficulty)
      ? state.achievementDifficulty
      : 'normal',
    digestAck: state.digestAck || {},
    lastBackupAt: typeof state.lastBackupAt === 'string' && !Number.isNaN(Date.parse(state.lastBackupAt))
      ? new Date(state.lastBackupAt).toISOString()
      : null,
    stats: {
      extinguishedCount: Math.max(0, Number(state.stats?.extinguishedCount) || 0)
    },
    updatedAt: Date.now()
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  return payload.updatedAt;
}

function normalizeStateObject(obj) {
  if (!obj || typeof obj !== 'object') return createEmptyState();

  const inkColors = sanitizeInkColorList(obj.inkColors);
  const validFamilyIds = new Set(inkColors.map((c) => c.id));
  const inkTraits = sanitizeInkTraitList(obj.inkTraits);
  const validTraitIds = new Set(inkTraits.map((tr) => tr.id));

  const paperLayouts = sanitizePaperTagList(obj.paperLayouts, DEFAULT_PAPER_LAYOUTS);
  const paperMaterials = sanitizePaperTagList(obj.paperMaterials, DEFAULT_PAPER_MATERIALS);
  const paperSizes = sanitizePaperTagList(obj.paperSizes, DEFAULT_PAPER_SIZES, 'custom');

  const tagCtx = {
    layoutIds: new Set(paperLayouts.map((x) => x.id)),
    materialIds: new Set(paperMaterials.map((x) => x.id)),
    sizeIds: new Set(paperSizes.map((x) => x.id)),
    fallbackLayout: resolveFallbackId(paperLayouts, 'blank'),
    fallbackMaterial: resolveFallbackId(paperMaterials, 'daily'),
    fallbackSize: resolveFallbackId(paperSizes, 'custom')
  };

  const inks = Array.isArray(obj.inks)
    ? obj.inks.map((i) => sanitizeInk(i, validFamilyIds, validTraitIds)).filter(Boolean)
    : [];
  const validInkIds = new Set(inks.map((i) => i.id));
  const pens = Array.isArray(obj.pens)
    ? obj.pens.map((p) => sanitizePen(p, validInkIds)).filter(Boolean)
    : [];
  const inkingLogs = Array.isArray(obj.inkingLogs)
    ? obj.inkingLogs.map(sanitizeInkingLog).filter(Boolean).slice(0, 200)
    : [];
  const papers = Array.isArray(obj.papers)
    ? obj.papers.map((p) => sanitizePaper(p, tagCtx)).filter(Boolean)
    : [];
  const wishlist = Array.isArray(obj.wishlist)
    ? obj.wishlist.map((w) => sanitizeWishlistItem(w, validFamilyIds, validTraitIds)).filter(Boolean)
    : [];
  const consumptionLogs = Array.isArray(obj.consumptionLogs)
    ? obj.consumptionLogs.map(sanitizeConsumptionLog).filter(Boolean).slice(0, 1000)
    : [];
  const archivedItems = Array.isArray(obj.archivedItems)
    ? obj.archivedItems.map((a) => sanitizeArchivedItem(a, tagCtx, validFamilyIds, validTraitIds)).filter(Boolean)
    : [];
  const customAchievements = Array.isArray(obj.customAchievements)
    ? obj.customAchievements.map(sanitizeCustomAchievement).filter(Boolean)
    : [];
  const achievementDifficulty = VALID_DIFFICULTIES.has(obj.achievementDifficulty)
    ? obj.achievementDifficulty
    : 'normal';
  const digestAck = sanitizeDigestAck(obj.digestAck);
  const lastBackupAt = typeof obj.lastBackupAt === 'string' && !Number.isNaN(Date.parse(obj.lastBackupAt))
    ? new Date(obj.lastBackupAt).toISOString()
    : null;
  const extinguishedCount = Math.max(0, Number(obj.stats?.extinguishedCount) || 0);
  const updatedAt = Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : null;

  return {
    inks,
    inkColors,
    inkTraits,
    pens,
    inkingLogs,
    papers,
    paperLayouts,
    paperMaterials,
    paperSizes,
    wishlist,
    consumptionLogs,
    archivedItems,
    customAchievements,
    achievementDifficulty,
    digestAck,
    lastBackupAt,
    stats: { extinguishedCount },
    updatedAt
  };
}

export function serializeBackup(state) {
  const envelope = {
    app: 'ink-ledger',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      inks: state.inks,
      inkColors: state.inkColors || cloneInkColors(DEFAULT_INK_COLORS),
      inkTraits: Array.isArray(state.inkTraits) ? state.inkTraits : cloneInkTraits(DEFAULT_INK_TRAITS),
      pens: state.pens || [],
      inkingLogs: state.inkingLogs || [],
      papers: state.papers || [],
      paperLayouts: state.paperLayouts || clonePaperTags(DEFAULT_PAPER_LAYOUTS),
      paperMaterials: state.paperMaterials || clonePaperTags(DEFAULT_PAPER_MATERIALS),
      paperSizes: state.paperSizes || clonePaperTags(DEFAULT_PAPER_SIZES),
      wishlist: state.wishlist,
      consumptionLogs: state.consumptionLogs || [],
      archivedItems: state.archivedItems || [],
      customAchievements: state.customAchievements || [],
      achievementDifficulty: VALID_DIFFICULTIES.has(state.achievementDifficulty)
        ? state.achievementDifficulty
        : 'normal',
      digestAck: state.digestAck || {},
      lastBackupAt: state.lastBackupAt || null,
      stats: {
        extinguishedCount: state.stats?.extinguishedCount || 0
      }
    }
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAndValidateBackup(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: t('err.emptyFile') };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: t('err.invalidJson') };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: t('err.invalidStructure') };
  }

  if (typeof parsed.app === 'string' && parsed.app.trim() && parsed.app.trim() !== 'ink-ledger') {
    const appNames = {
      'paper-bujo': '紙上收件匣 (paper-bujo)',
      'reading-bookmark': '斷點書籤 (reading-bookmark)',
      'vanity-box': '梳妝與私物盒 (vanity-box)'
    };
    const label = appNames[parsed.app.trim()] || parsed.app.trim();
    return { ok: false, error: t('err.wrongApp', { app: label }) };
  }

  if (typeof parsed._app === 'string' && parsed._app.trim() && parsed._app.trim() !== 'ink-ledger') {
    const appNames = {
      'vanity-box': '梳妝與私物盒 (vanity-box)',
      'paper-bujo': '紙上收件匣 (paper-bujo)',
      'reading-bookmark': '斷點書籤 (reading-bookmark)'
    };
    const label = appNames[parsed._app.trim()] || parsed._app.trim();
    return { ok: false, error: t('err.wrongApp', { app: label }) };
  }

  const source = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (
    !Array.isArray(source.inks) &&
    !Array.isArray(source.wishlist) &&
    !Array.isArray(source.pens) &&
    !Array.isArray(source.papers) &&
    !Array.isArray(source.archivedItems) &&
    !Array.isArray(source.consumptionLogs) &&
    !Array.isArray(source.customAchievements)
  ) {
    return { ok: false, error: t('err.noValidData') };
  }

  const normalized = normalizeStateObject(source);
  return {
    ok: true,
    data: normalized,
    summary: {
      inkCount: normalized.inks.length,
      traitCount: normalized.inkTraits.length,
      penCount: normalized.pens.length,
      paperCount: normalized.papers.length,
      logCount: normalized.consumptionLogs.length,
      archivedCount: normalized.archivedItems.length,
      wishlistCount: normalized.wishlist.length,
      extinguishedCount: normalized.stats.extinguishedCount,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null
    }
  };
}

export function mergeState(current, incoming) {
  const inkMap = new Map(current.inks.map((item) => [item.id, item]));
  for (const inc of incoming.inks) {
    const existing = inkMap.get(inc.id);
    if (!existing || (inc.updatedAt || 0) >= (existing.updatedAt || 0)) {
      inkMap.set(inc.id, inc);
    }
  }

  const penMap = new Map((current.pens || []).map((item) => [item.id, item]));
  for (const inc of incoming.pens || []) {
    const existing = penMap.get(inc.id);
    if (!existing || (inc.updatedAt || 0) >= (existing.updatedAt || 0)) {
      penMap.set(inc.id, inc);
    }
  }

  const paperMap = new Map((current.papers || []).map((item) => [item.id, item]));
  for (const inc of incoming.papers || []) {
    const existing = paperMap.get(inc.id);
    if (!existing || (inc.updatedAt || 0) >= (existing.updatedAt || 0)) {
      paperMap.set(inc.id, inc);
    }
  }

  const mergedInkColors = mergeInkColorLists(
    current.inkColors || cloneInkColors(DEFAULT_INK_COLORS),
    incoming.inkColors
  );
  const mergedInkTraits = mergeInkTraitLists(
    Array.isArray(current.inkTraits) ? current.inkTraits : cloneInkTraits(DEFAULT_INK_TRAITS),
    incoming.inkTraits
  );
  const mergedLayouts = mergePaperTagLists(
    current.paperLayouts || clonePaperTags(DEFAULT_PAPER_LAYOUTS),
    incoming.paperLayouts
  );
  const mergedMaterials = mergePaperTagLists(
    current.paperMaterials || clonePaperTags(DEFAULT_PAPER_MATERIALS),
    incoming.paperMaterials
  );
  const mergedSizes = mergePaperTagLists(
    current.paperSizes || clonePaperTags(DEFAULT_PAPER_SIZES),
    incoming.paperSizes,
    'custom'
  );

  const customAchMap = new Map((current.customAchievements || []).map((a) => [a.id, a]));
  for (const inc of incoming.customAchievements || []) {
    if (!customAchMap.has(inc.id)) customAchMap.set(inc.id, inc);
  }

  const logMap = new Map((current.inkingLogs || []).map((item) => [item.id, item]));
  for (const inc of incoming.inkingLogs || []) {
    if (!logMap.has(inc.id)) logMap.set(inc.id, inc);
  }
  const mergedInkingLogs = Array.from(logMap.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 200);

  const clogMap = new Map((current.consumptionLogs || []).map((item) => [item.id, item]));
  for (const inc of incoming.consumptionLogs || []) {
    if (!clogMap.has(inc.id)) clogMap.set(inc.id, inc);
  }
  const mergedConsumptionLogs = Array.from(clogMap.values())
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, 1000);

  const archMap = new Map((current.archivedItems || []).map((item) => [item.id, item]));
  for (const inc of incoming.archivedItems || []) {
    if (!archMap.has(inc.id)) archMap.set(inc.id, inc);
  }
  const mergedArchived = Array.from(archMap.values())
    .sort((a, b) => Date.parse(b.archivedAt) - Date.parse(a.archivedAt));

  const wishMap = new Map(current.wishlist.map((item) => [item.id, item]));
  for (const inc of incoming.wishlist) {
    if (!wishMap.has(inc.id)) wishMap.set(inc.id, inc);
  }

  const curBackupMs = current.lastBackupAt ? Date.parse(current.lastBackupAt) : 0;
  const incBackupMs = incoming.lastBackupAt ? Date.parse(incoming.lastBackupAt) : 0;
  const latestBackupAt = curBackupMs >= incBackupMs
    ? (current.lastBackupAt || null)
    : (incoming.lastBackupAt || null);

  return {
    inks: Array.from(inkMap.values()),
    inkColors: mergedInkColors,
    inkTraits: mergedInkTraits,
    pens: Array.from(penMap.values()),
    papers: Array.from(paperMap.values()),
    paperLayouts: mergedLayouts,
    paperMaterials: mergedMaterials,
    paperSizes: mergedSizes,
    inkingLogs: mergedInkingLogs,
    consumptionLogs: mergedConsumptionLogs,
    archivedItems: mergedArchived,
    customAchievements: Array.from(customAchMap.values()),
    achievementDifficulty: current.achievementDifficulty || incoming.achievementDifficulty || 'normal',
    digestAck: { ...(current.digestAck || {}), ...(incoming.digestAck || {}) },
    lastBackupAt: latestBackupAt,
    wishlist: Array.from(wishMap.values()),
    stats: {
      extinguishedCount: Math.max(
        current.stats?.extinguishedCount || 0,
        incoming.stats?.extinguishedCount || 0
      )
    },
    updatedAt: Date.now()
  };
}
