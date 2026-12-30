// Pens View: Manage Fountain Pens, Default Fill Capacity, Quick Inking, and Recent Inking History
import { ICONS } from '../constants.js';
import { t } from '../i18n.js';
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
      <span>${escapeHtml(t('pens.filterAll'))}</span>
      <span class="pill-count">${stats.totalPens}</span>
    </button>
    <button type="button" class="pill ${viewState.filter === 'inked' ? 'is-active' : ''}" data-pen-filter="inked">
      <span style="display:inline-flex;width:12px;height:12px;">${ICONS.nib}</span>
      <span>${escapeHtml(t('pens.filterInked'))}</span>
      <span class="pill-count">${stats.inkedPens}</span>
    </button>
    <button type="button" class="pill ${viewState.filter === 'empty' ? 'is-active' : ''}" data-pen-filter="empty">
      <span>${escapeHtml(t('pens.filterEmpty'))}</span>
      <span class="pill-count">${Math.max(0, stats.totalPens - stats.inkedPens)}</span>
    </button>
  `;

  let listHtml = '';
  if (pens.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">${escapeHtml(t('pens.emptyTitle'))}</h2>
        <p class="empty-desc">${escapeHtml(t('pens.emptyDesc'))}</p>
        <button type="button" class="btn btn-primary" data-action="add-first-pen">
          ${ICONS.plus}
          <span>${escapeHtml(t('pens.addFirst'))}</span>
        </button>
      </div>
    `;
  } else if (filtered.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">${escapeHtml(t('pens.noMatchTitle'))}</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-pen-filter="all">${escapeHtml(t('pens.showAll'))}</button>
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
          <span>${escapeHtml(t('pens.recentLogs'))}</span>
          <span class="form-hint">${escapeHtml(t('pens.latestLogsHint', { n: recentLogs.length }))}</span>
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

  const unitPen = t('pens.unitPen');
  const unitTimes = t('pens.unitTimes');

  container.innerHTML = `
    <div class="summary-strip" aria-label="${escapeHtml(t('nav.pens'))}">
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('pens.statTotal'))}</span>
        <span class="summary-value">${stats.totalPens}${unitPen ? `<small>${escapeHtml(unitPen)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('pens.statInked'))}</span>
        <span class="summary-value">${stats.inkedPens}${unitPen ? `<small>${escapeHtml(unitPen)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('pens.statLogs'))}</span>
        <span class="summary-value">${stats.totalFills}${unitTimes ? `<small>${escapeHtml(unitTimes)}</small>` : ''}</span>
      </div>
    </div>

    <div class="filter-pills" role="group">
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
        <span class="swatch-hex">${escapeHtml(t('pens.emptySwatch'))}</span>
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
            ${pen.nib ? `<span class="tag">${escapeHtml(t('pens.nibTag', { nib: pen.nib }))}</span>` : ''}
            <span class="tag">${escapeHtml(t('pens.capTag', { ml: formatMl(pen.fillCapacityMl) }))}</span>
            ${isInked ? `<span class="tag tag-inked">${ICONS.nib}<span>${escapeHtml(t('inv.badgeInked'))}</span></span>` : ''}
          </div>
        </div>

        ${
          isInked
            ? `
              <div class="pen-loaded-box">
                <span class="pen-loaded-name">${escapeHtml(t('pens.loadedInk', { name: loadedInk.name }))} <span style="color:var(--ink-muted);font-weight:400;">· ${escapeHtml(loadedInk.brand)}</span></span>
                <span class="pen-loaded-meta">${pen.lastInkedAt ? formatShortDate(pen.lastInkedAt) : escapeHtml(t('inv.badgeInked'))}</span>
              </div>
            `
            : `<p class="form-hint" style="margin:0;">${escapeHtml(t('pens.idleHint'))}</p>`
        }

        ${pen.note ? `<p class="ink-note">${escapeHtml(pen.note)}</p>` : ''}

        <div class="ink-actions">
          <button type="button" class="btn btn-xs btn-secondary" data-action="ink-this-pen" data-id="${escapeHtml(pen.id)}">
            ${ICONS.drop}
            <span>${escapeHtml(isInked ? t('pens.actionRefill') : t('pens.actionInk'))}</span>
          </button>
          ${
            isInked
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="unink-pen" data-id="${escapeHtml(pen.id)}">${escapeHtml(t('pens.actionUnink'))}</button>`
              : ''
          }
          <span class="ink-actions-spacer"></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="edit-pen" data-id="${escapeHtml(pen.id)}">${escapeHtml(t('common.edit'))}</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="delete-pen" data-id="${escapeHtml(pen.id)}" style="color:var(--accent-danger);">${escapeHtml(t('common.delete'))}</button>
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
        showToast(t('pens.toastNoInks'));
        return;
      }
      openInkingModal({ penId: btn.dataset.id });
    });
  });

  container.querySelectorAll('[data-action="unink-pen"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pen = (getState().pens || []).find((p) => p.id === btn.dataset.id);
      if (uninkPen(btn.dataset.id) && pen) {
        showToast(t('pens.toastUninked', { name: formatPenDisplayName(pen) }));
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
        title: t('pens.confirmDeleteTitle'),
        message: t('pens.confirmDeleteMsg', { name: formatPenDisplayName(pen) }),
        confirmLabel: t('inv.confirmDeleteBtn'),
        danger: true,
        onConfirm: () => {
          deletePen(pen.id);
          showToast(t('pens.toastDeleted', { name: pen.name }));
        }
      });
    });
  });
}
