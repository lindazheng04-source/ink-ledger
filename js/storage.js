// Pure Storage & JSON Backup Serialization / Validation Module (Zero DOM dependencies)
import { STORAGE_KEY, BACKUP_VERSION, COLOR_FAMILIES, COOLDOWN_MS } from './constants.js';
import { normalizeHex } from './colorExtractor.js';

const VALID_FAMILIES = new Set(COLOR_FAMILIES.map((f) => f.id));

export function createEmptyState() {
  return {
    inks: [],
    wishlist: [],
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
  const remainingNum = Number(raw.remainingPct);
  const now = Date.now();

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('ink'),
    brand: brand || '未標註品牌',
    name: name || '未命名墨水',
    family: VALID_FAMILIES.has(raw.family) ? raw.family : 'black',
    hex: normalizeHex(raw.hex) || '#2F3E4E',
    capacityMl: Number.isFinite(capacityNum) && capacityNum > 0 ? Math.min(1000, Math.round(capacityNum * 10) / 10) : 30,
    remainingPct: Number.isFinite(remainingNum) ? Math.max(0, Math.min(100, Math.round(remainingNum))) : 100,
    isInked: Boolean(raw.isInked),
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) : '',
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
    brand: brand || '未標註品牌',
    name: name || '未命名墨水',
    family: VALID_FAMILIES.has(raw.family) ? raw.family : 'black',
    hex: normalizeHex(raw.hex) || '#2F3E4E',
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) : '',
    createdAt,
    cooldownEndsAt
  };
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
    wishlist: state.wishlist,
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
  const wishlist = Array.isArray(obj.wishlist) ? obj.wishlist.map(sanitizeWishlistItem).filter(Boolean) : [];
  const extinguishedCount = Math.max(0, Number(obj.stats?.extinguishedCount) || 0);
  const updatedAt = Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : null;
  return {
    inks,
    wishlist,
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
      wishlist: state.wishlist,
      stats: {
        extinguishedCount: state.stats?.extinguishedCount || 0
      }
    }
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAndValidateBackup(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: '檔案內容為空。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式不正確，請確認是否為本系統匯出的備份檔。' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '備份檔結構無效。' };
  }

  // Accept either wrapped envelope { app, version, data } or raw { inks, wishlist }
  const source = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (!Array.isArray(source.inks) && !Array.isArray(source.wishlist)) {
    return { ok: false, error: '找不到有效的墨水庫（inks）或冷靜清單（wishlist）資料。' };
  }

  const normalized = normalizeStateObject(source);
  return {
    ok: true,
    data: normalized,
    summary: {
      inkCount: normalized.inks.length,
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

  const wishMap = new Map(current.wishlist.map((item) => [item.id, item]));
  for (const inc of incoming.wishlist) {
    if (!wishMap.has(inc.id)) {
      wishMap.set(inc.id, inc);
    }
  }

  return {
    inks: Array.from(inkMap.values()),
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
