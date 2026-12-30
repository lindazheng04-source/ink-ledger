// Inventory View: Ink Stock, Quick Color-Family Filtering, and Remaining Volume Meters
import { COLOR_FAMILIES, FAMILY_MAP, ICONS } from '../constants.js';
import {
  deleteInk,
  getInventoryStats,
  getState,
  loadSampleDataset,
  toggleInkInked
} from '../store.js';
import { openConfirmModal, openInkModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

const viewState = {
  familyFilter: 'all', // 'all' | 'inked' | familyId
  searchQuery: ''
};

export function renderInventoryView(container) {
  const { inks } = getState();
  const stats = getInventoryStats();

  // Count per family for quick filter pills
  const familyCounts = {};
  for (const ink of inks) {
    familyCounts[ink.family] = (familyCounts[ink.family] || 0) + 1;
  }

  // Apply filter + search
  const q = viewState.searchQuery.trim().toLowerCase();
  const filtered = inks.filter((ink) => {
    if (viewState.familyFilter === 'inked' && !ink.isInked) return false;
    if (
      viewState.familyFilter !== 'all' &&
      viewState.familyFilter !== 'inked' &&
      ink.family !== viewState.familyFilter
    ) {
      return false;
    }
    if (q) {
      const hay = `${ink.brand} ${ink.name} ${ink.note} ${ink.hex}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const pillsHtml = [
    `<button type="button" class="pill ${viewState.familyFilter === 'all' ? 'is-active' : ''}" data-filter="all">
      <span>全部</span>
      <span class="pill-count">${inks.length}</span>
    </button>`,
    `<button type="button" class="pill ${viewState.familyFilter === 'inked' ? 'is-active' : ''}" data-filter="inked">
      <span style="display:inline-flex;width:12px;height:12px;">${ICONS.nib}</span>
      <span>上墨中</span>
      <span class="pill-count">${stats.inkedCount}</span>
    </button>`,
    ...COLOR_FAMILIES.map((f) => {
      const count = familyCounts[f.id] || 0;
      const isActive = viewState.familyFilter === f.id;
      return `<button type="button" class="pill ${isActive ? 'is-active' : ''}" data-filter="${f.id}">
        <span class="pill-dot" style="background-color:${f.dot};"></span>
        <span>${f.label}</span>
        <span class="pill-count">${count}</span>
      </button>`;
    })
  ].join('');

  let listHtml = '';
  if (inks.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">墨水庫目前是空的</h2>
        <p class="empty-desc">上傳墨水色卡或寫字照片，自動吸取主色碼建立你的第一筆墨水檔案。</p>
        <div class="panel-actions" style="justify-content:center;">
          <button type="button" class="btn btn-primary" data-action="add-first-ink">
            ${ICONS.plus}
            <span>記錄第一瓶墨水</span>
          </button>
          <button type="button" class="btn btn-secondary" data-action="load-sample">
            <span>載入範例資料試用</span>
          </button>
        </div>
      </div>
    `;
  } else if (filtered.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.bottle}</span>
        <h2 class="empty-title">找不到符合條件的墨水</h2>
        <p class="empty-desc">可以清除搜尋字詞或切換回「全部」查看完整庫存。</p>
        <button type="button" class="btn btn-secondary btn-sm" data-action="reset-filters">重置篩選條件</button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${filtered.map(renderInkCard).join('')}</div>`;
  }

  container.innerHTML = `
    <div class="summary-strip" aria-label="庫存統計">
      <div class="summary-cell">
        <span class="summary-label">持有墨水</span>
        <span class="summary-value">${stats.totalBottles}<small>瓶</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">上墨中</span>
        <span class="summary-value">${stats.inkedCount}<small>支</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">總剩餘量</span>
        <span class="summary-value">${stats.totalRemainingMl}<small>ml</small></span>
      </div>
    </div>

    <div class="filter-panel">
      <div class="search-row">
        <input
          type="search"
          class="input-field"
          id="inventory-search"
          placeholder="搜尋品牌、墨水名稱或備註…"
          value="${escapeHtml(viewState.searchQuery)}"
          aria-label="搜尋墨水"
        >
      </div>
      <div class="filter-pills" role="group" aria-label="依色系快速篩選">
        ${pillsHtml}
      </div>
    </div>

    ${listHtml}
  `;

  bindInventoryEvents(container);
}

function renderInkCard(ink) {
  const familyLabel = FAMILY_MAP[ink.family]?.label || '未分類';
  const remainingMl = Math.round(((ink.capacityMl * ink.remainingPct) / 100) * 10) / 10;

  return `
    <article class="ink-card" data-ink-id="${escapeHtml(ink.id)}">
      <div class="swatch-block">
        <div class="swatch-chip" style="background-color:${escapeHtml(ink.hex)};" title="${escapeHtml(ink.hex)}"></div>
        <span class="swatch-hex">${escapeHtml(ink.hex)}</span>
      </div>

      <div class="ink-body">
        <div class="ink-top">
          <div>
            <div class="ink-brand">${escapeHtml(ink.brand)}</div>
            <h2 class="ink-name">${escapeHtml(ink.name)}</h2>
          </div>
          <div class="ink-badges">
            <span class="tag">${escapeHtml(familyLabel)}</span>
            ${
              ink.isInked
                ? `<span class="tag tag-inked">${ICONS.nib}<span>上墨中</span></span>`
                : ''
            }
          </div>
        </div>

        <div class="meter-row">
          <div class="meter-meta">
            <span>容量 ${ink.capacityMl} ml · 剩餘約 ${remainingMl} ml</span>
            <span>${ink.remainingPct}%</span>
          </div>
          <div class="meter-track" aria-label="剩餘百分比 ${ink.remainingPct}%">
            <div class="meter-fill" style="width:${ink.remainingPct}%;background-color:${escapeHtml(ink.hex)};"></div>
          </div>
        </div>

        ${ink.note ? `<p class="ink-note">${escapeHtml(ink.note)}</p>` : ''}

        <div class="ink-actions">
          <button type="button" class="btn btn-xs ${ink.isInked ? 'btn-secondary' : 'btn-ghost'}" data-action="toggle-inked" data-id="${escapeHtml(ink.id)}">
            ${ICONS.nib}
            <span>${ink.isInked ? '結束上墨' : '設為上墨中'}</span>
          </button>
          <span class="ink-actions-spacer"></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="edit-ink" data-id="${escapeHtml(ink.id)}">編輯</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="delete-ink" data-id="${escapeHtml(ink.id)}" style="color:var(--accent-danger);">刪除</button>
        </div>
      </div>
    </article>
  `;
}

function bindInventoryEvents(container) {
  const searchInput = container.querySelector('#inventory-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const caret = e.target.selectionStart;
      viewState.searchQuery = e.target.value;
      renderInventoryView(container);
      const nextInput = container.querySelector('#inventory-search');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(caret, caret);
      }
    });
  }

  container.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.familyFilter = btn.dataset.filter;
      renderInventoryView(container);
    });
  });

  const addFirst = container.querySelector('[data-action="add-first-ink"]');
  if (addFirst) {
    addFirst.addEventListener('click', () => openInkModal(null));
  }

  const loadSample = container.querySelector('[data-action="load-sample"]');
  if (loadSample) {
    loadSample.addEventListener('click', () => {
      loadSampleDataset();
      showToast('已載入範例墨水與冷靜清單');
    });
  }

  const resetBtn = container.querySelector('[data-action="reset-filters"]');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      viewState.familyFilter = 'all';
      viewState.searchQuery = '';
      renderInventoryView(container);
    });
  }

  container.querySelectorAll('[data-action="toggle-inked"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const updated = toggleInkInked(btn.dataset.id);
      if (updated) {
        showToast(updated.isInked ? `已標記「${updated.name}」為上墨中` : `已取消「${updated.name}」的上墨標記`);
      }
    });
  });

  container.querySelectorAll('[data-action="edit-ink"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ink = getState().inks.find((i) => i.id === btn.dataset.id);
      if (ink) openInkModal(ink);
    });
  });

  container.querySelectorAll('[data-action="delete-ink"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ink = getState().inks.find((i) => i.id === btn.dataset.id);
      if (!ink) return;
      openConfirmModal({
        title: '刪除墨水記錄',
        message: `確定要從墨水庫中刪除「${ink.brand} ${ink.name}」嗎？此操作無法復原。`,
        confirmLabel: '確認刪除',
        danger: true,
        onConfirm: () => {
          deleteInk(ink.id);
          showToast(`已刪除「${ink.name}」`);
        }
      });
    });
  });
}
