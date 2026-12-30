// Pens View: Manage Fountain Pens, Default Fill Capacity, Quick Inking, and Recent Inking History
import { ICONS } from '../constants.js';
import {
  deletePen,
  formatMl,
  formatPenDisplayName,
  getPenStats,
  getState,
  uninkPen
} from '../store.js';
import {
  openConfirmModal,
  openInkingModal,
  openPenModal
} from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

const viewState = {
  filter: 'all' // 'all' | 'inked' | 'empty'
};

function formatShortDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function renderPensView(container) {
  const { pens = [], inks = [], inkingLogs = [] } = getState();
  const stats = getPenStats();
  const inkMap = new Map(inks.map((i) => [i.id, i]));

  const filtered = pens.filter((pen) => {
    if (viewState.filter === 'inked') return Boolean(pen.currentInkId && inkMap.has(pen.currentInkId));
    if (viewState.filter === 'empty') return !pen.currentInkId || !inkMap.has(pen.currentInkId);
    return true;
  });

  const pillsHtml = `
    <button type="button" class="pill ${viewState.filter === 'all' ? 'is-active' : ''}" data-pen-filter="all">
      <span>全部鋼筆</span>
      <span class="pill-count">${stats.totalPens}</span>
    </button>
    <button type="button" class="pill ${viewState.filter === 'inked' ? 'is-active' : ''}" data-pen-filter="inked">
      <span style="display:inline-flex;width:12px;height:12px;">${ICONS.nib}</span>
      <span>上墨中</span>
      <span class="pill-count">${stats.inkedPens}</span>
    </button>
    <button type="button" class="pill ${viewState.filter === 'empty' ? 'is-active' : ''}" data-pen-filter="empty">
      <span>空筆閒置</span>
      <span class="pill-count">${Math.max(0, stats.totalPens - stats.inkedPens)}</span>
    </button>
  `;

  let listHtml = '';
  if (pens.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">尚未建立鋼筆清單</h2>
        <p class="empty-desc">新增常用鋼筆與單次上墨容量（ml），之後在墨水庫或此頁上墨即可直接點選並自動扣除墨水容量。</p>
        <button type="button" class="btn btn-primary" data-action="add-first-pen">
          ${ICONS.plus}
          <span>新增第一支鋼筆</span>
        </button>
      </div>
    `;
  } else if (filtered.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">此狀態下沒有鋼筆</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-pen-filter="all">顯示全部鋼筆</button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${filtered.map((pen) => renderPenCard(pen, inkMap)).join('')}</div>`;
  }

  const recentLogs = inkingLogs.slice(0, 15);
  const logsHtml = recentLogs.length
    ? `
      <div class="filter-panel">
        <h2 class="section-heading">
          <span>近期上墨紀錄</span>
          <span class="form-hint">最新 ${recentLogs.length} 筆</span>
        </h2>
        <div class="log-list">
          ${recentLogs
            .map(
              (log) => `
            <div class="log-item">
              <span class="log-swatch" style="background-color:${escapeHtml(log.inkHex)};"></span>
              <div class="log-main">
                <div class="log-line">${escapeHtml(log.penLabel)} ← ${escapeHtml(log.inkLabel)}</div>
                <div class="log-date">${escapeHtml(formatShortDate(log.timestamp))}</div>
              </div>
              <span class="log-amount">${log.deducted ? `-${formatMl(log.amountMl)} ml` : `${formatMl(log.amountMl)} ml`}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="summary-strip" aria-label="鋼筆統計">
      <div class="summary-cell">
        <span class="summary-label">持有鋼筆</span>
        <span class="summary-value">${stats.totalPens}<small>支</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">上墨中</span>
        <span class="summary-value">${stats.inkedPens}<small>支</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">上墨紀錄</span>
        <span class="summary-value">${stats.totalFills}<small>次</small></span>
      </div>
    </div>

    <div class="filter-pills" role="group" aria-label="篩選鋼筆狀態">
      ${pillsHtml}
    </div>

    ${listHtml}
    ${logsHtml}
  `;

  bindPensEvents(container);
}

function renderPenCard(pen, inkMap) {
  const loadedInk = pen.currentInkId ? inkMap.get(pen.currentInkId) : null;
  const isInked = Boolean(loadedInk);

  const leftBlock = isInked
    ? `
      <div class="swatch-block">
        <div class="swatch-chip" style="background-color:${escapeHtml(loadedInk.hex)};" title="${escapeHtml(loadedInk.name)}"></div>
        <span class="swatch-hex">${escapeHtml(loadedInk.hex)}</span>
      </div>
    `
    : `
      <div class="swatch-block">
        <div class="swatch-empty-pen" aria-hidden="true">${ICONS.nib}</div>
        <span class="swatch-hex">空筆</span>
      </div>
    `;

  return `
    <article class="ink-card" data-pen-id="${escapeHtml(pen.id)}">
      ${leftBlock}

      <div class="ink-body">
        <div class="ink-top">
          <div>
            ${pen.brand ? `<div class="ink-brand">${escapeHtml(pen.brand)}</div>` : ''}
            <h2 class="ink-name">${escapeHtml(pen.name)}</h2>
          </div>
          <div class="ink-badges">
            ${pen.nib ? `<span class="tag">${escapeHtml(pen.nib)} 尖</span>` : ''}
            <span class="tag">容量 ${formatMl(pen.fillCapacityMl)} ml</span>
            ${isInked ? `<span class="tag tag-inked">${ICONS.nib}<span>上墨中</span></span>` : ''}
          </div>
        </div>

        ${
          isInked
            ? `
              <div class="pen-loaded-box">
                <span class="pen-loaded-name">目前墨水：${escapeHtml(loadedInk.name)} <span style="color:var(--ink-muted);font-weight:400;">· ${escapeHtml(loadedInk.brand)}</span></span>
                <span class="pen-loaded-meta">${pen.lastInkedAt ? formatShortDate(pen.lastInkedAt) : '上墨中'}</span>
              </div>
            `
            : `<p class="form-hint" style="margin:0;">目前為空筆閒置，點下方按鈕可直接選墨上墨並扣墨。</p>`
        }

        ${pen.note ? `<p class="ink-note">${escapeHtml(pen.note)}</p>` : ''}

        <div class="ink-actions">
          <button type="button" class="btn btn-xs btn-secondary" data-action="ink-this-pen" data-id="${escapeHtml(pen.id)}">
            ${ICONS.drop}
            <span>${isInked ? '補墨 / 換墨' : '選擇墨水上墨'}</span>
          </button>
          ${
            isInked
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="unink-pen" data-id="${escapeHtml(pen.id)}">洗筆卸墨</button>`
              : ''
          }
          <span class="ink-actions-spacer"></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="edit-pen" data-id="${escapeHtml(pen.id)}">編輯</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="delete-pen" data-id="${escapeHtml(pen.id)}" style="color:var(--accent-danger);">刪除</button>
        </div>
      </div>
    </article>
  `;
}

function bindPensEvents(container) {
  container.querySelectorAll('[data-pen-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.filter = btn.dataset.penFilter;
      renderPensView(container);
    });
  });

  const addFirst = container.querySelector('[data-action="add-first-pen"]');
  if (addFirst) {
    addFirst.addEventListener('click', () => openPenModal(null));
  }

  container.querySelectorAll('[data-action="ink-this-pen"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { inks } = getState();
      if (inks.length === 0) {
        showToast('墨水庫目前是空的，請先新增墨水再上墨');
        return;
      }
      openInkingModal({ penId: btn.dataset.id });
    });
  });

  container.querySelectorAll('[data-action="unink-pen"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pen = (getState().pens || []).find((p) => p.id === btn.dataset.id);
      if (uninkPen(btn.dataset.id) && pen) {
        showToast(`已將「${formatPenDisplayName(pen)}」標記為洗筆卸墨`);
      }
    });
  });

  container.querySelectorAll('[data-action="edit-pen"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pen = (getState().pens || []).find((p) => p.id === btn.dataset.id);
      if (pen) openPenModal(pen);
    });
  });

  container.querySelectorAll('[data-action="delete-pen"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pen = (getState().pens || []).find((p) => p.id === btn.dataset.id);
      if (!pen) return;
      openConfirmModal({
        title: '刪除鋼筆資料',
        message: `確定要刪除「${formatPenDisplayName(pen)}」嗎？已記錄的歷史上墨日誌仍會保留。`,
        confirmLabel: '確認刪除',
        danger: true,
        onConfirm: () => {
          deletePen(pen.id);
          showToast(`已刪除「${pen.name}」`);
        }
      });
    });
  });
}
