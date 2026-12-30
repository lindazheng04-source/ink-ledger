// Pure Storage & JSON Backup Serialization / Validation Module (Backwards-compatible with v1-v4)
import {
  STORAGE_KEY,
  BACKUP_VERSION,
  COLOR_FAMILIES,
  PAPER_SIZES,
  PAPER_LAYOUTS,
  PAPER_TYPES,
  COOLDOWN_MS
} from './constants.js';
import { normalizeHex } from './colorExtractor.js';
import { t } from './i18n.js';

const VALID_FAMILIES = new Set(COLOR_FAMILIES.map((f) => f.id));
const VALID_PAPER_SIZES = new Set(PAPER_SIZES);
const VALID_PAPER_LAYOUTS = new Set(PAPER_LAYOUTS);
const VALID_PAPER_TYPES = new Set(PAPER_TYPES);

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

export function createEmptyState() {
  return {
    inks: [],
    pens: [],
    inkingLogs: [],
    papers: [],
    wishlist: [],
    consumptionLogs: [],
    archivedItems: [],
    digestAck: {},
    lastBackupAt: null,
    stats: {
      extinguishedCount: 0
    },
    updatedAt: null
  };
}

function sanitizeInk(raw) {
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
    family: VALID_FAMILIES.has(raw.family) ? raw.family : 'black',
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

function sanitizePaper(raw) {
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

  const size = VALID_PAPER_SIZES.has(raw.size) ? raw.size : 'custom';
  const customSize = typeof raw.customSize === 'string' ? raw.customSize.trim().slice(0, 40) : '';

  const now = Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('paper'),
    name: name.slice(0, 120),
    size,
    customSize,
    layout: VALID_PAPER_LAYOUTS.has(raw.layout) ? raw.layout : 'blank',
    paperType: VALID_PAPER_TYPES.has(raw.paperType) ? raw.paperType : 'daily',
    totalSheets,
    remainingSheets,
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now
  };
}

function sanitizeWishlistItem(raw) {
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
    family: VALID_FAMILIES.has(raw.family) ? raw.family : 'black',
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

function sanitizeArchivedItem(raw) {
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
      family: VALID_FAMILIES.has(raw.family) ? raw.family : 'black',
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
    size: VALID_PAPER_SIZES.has(raw.size) ? raw.size : 'custom',
    customSize: typeof raw.customSize === 'string' ? raw.customSize.trim().slice(0, 40) : '',
    layout: VALID_PAPER_LAYOUTS.has(raw.layout) ? raw.layout : 'blank',
    paperType: VALID_PAPER_TYPES.has(raw.paperType) ? raw.paperType : 'daily',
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
    pens: state.pens || [],
    inkingLogs: (state.inkingLogs || []).slice(0, 200),
    papers: state.papers || [],
    wishlist: state.wishlist,
    consumptionLogs: (state.consumptionLogs || []).slice(0, 1000),
    archivedItems: state.archivedItems || [],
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
  const inks = Array.isArray(obj.inks) ? obj.inks.map(sanitizeInk).filter(Boolean) : [];
  const validInkIds = new Set(inks.map((i) => i.id));
  const pens = Array.isArray(obj.pens)
    ? obj.pens.map((p) => sanitizePen(p, validInkIds)).filter(Boolean)
    : [];
  const inkingLogs = Array.isArray(obj.inkingLogs)
    ? obj.inkingLogs.map(sanitizeInkingLog).filter(Boolean).slice(0, 200)
    : [];
  const papers = Array.isArray(obj.papers)
    ? obj.papers.map(sanitizePaper).filter(Boolean)
    : [];
  const wishlist = Array.isArray(obj.wishlist)
    ? obj.wishlist.map(sanitizeWishlistItem).filter(Boolean)
    : [];
  const consumptionLogs = Array.isArray(obj.consumptionLogs)
    ? obj.consumptionLogs.map(sanitizeConsumptionLog).filter(Boolean).slice(0, 1000)
    : [];
  const archivedItems = Array.isArray(obj.archivedItems)
    ? obj.archivedItems.map(sanitizeArchivedItem).filter(Boolean)
    : [];
  const digestAck = sanitizeDigestAck(obj.digestAck);
  const lastBackupAt = typeof obj.lastBackupAt === 'string' && !Number.isNaN(Date.parse(obj.lastBackupAt))
    ? new Date(obj.lastBackupAt).toISOString()
    : null;
  const extinguishedCount = Math.max(0, Number(obj.stats?.extinguishedCount) || 0);
  const updatedAt = Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : null;

  return {
    inks,
    pens,
    inkingLogs,
    papers,
    wishlist,
    consumptionLogs,
    archivedItems,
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
      pens: state.pens || [],
      inkingLogs: state.inkingLogs || [],
      papers: state.papers || [],
      wishlist: state.wishlist,
      consumptionLogs: state.consumptionLogs || [],
      archivedItems: state.archivedItems || [],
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
      'reading-bookmark': '斷點書籤 (reading-bookmark)'
    };
    const label = appNames[parsed.app.trim()] || parsed.app.trim();
    return { ok: false, error: t('err.wrongApp', { app: label }) };
  }

  const source = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (
    !Array.isArray(source.inks) &&
    !Array.isArray(source.wishlist) &&
    !Array.isArray(source.pens) &&
    !Array.isArray(source.papers) &&
    !Array.isArray(source.archivedItems) &&
    !Array.isArray(source.consumptionLogs)
  ) {
    return { ok: false, error: t('err.noValidData') };
  }

  const normalized = normalizeStateObject(source);
  return {
    ok: true,
    data: normalized,
    summary: {
      inkCount: normalized.inks.length,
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
    pens: Array.from(penMap.values()),
    papers: Array.from(paperMap.values()),
    inkingLogs: mergedInkingLogs,
    consumptionLogs: mergedConsumptionLogs,
    archivedItems: mergedArchived,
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
