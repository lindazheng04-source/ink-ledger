// Papers View: Minimalist Whole-Pad Tracker with Size/Layout/Type Filters, -1/+1, & Anti-Misclick Archive
import { ICONS, PAPER_LAYOUTS, PAPER_SIZES, PAPER_TYPES } from '../constants.js';
import {
  getPaperLayoutLabel,
  getPaperSizeLabel,
  getPaperTypeLabel,
  t
} from '../i18n.js';
import {
  adjustPaperSheets,
  archiveFinishedPaper,
  deletePaper,
  getState
} from '../store.js';
import { openConfirmModal, openPaperModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

const viewState = {
  sizeFilter: 'all',   // 'all' | PAPER_SIZES
  layoutFilter: 'all', // 'all' | PAPER_LAYOUTS
  typeFilter: 'all'    // 'all' | PAPER_TYPES
};

export function renderPapersView(container) {
  const { papers = [] } = getState();

  const filtered = papers.filter((paper) => {
    if (viewState.sizeFilter !== 'all' && paper.size !== viewState.sizeFilter) {
      return false;
    }
    if (viewState.layoutFilter !== 'all' && paper.layout !== viewState.layoutFilter) {
      return false;
    }
    if (viewState.typeFilter !== 'all' && paper.paperType !== viewState.typeFilter) {
      return false;
    }
    return true;
  });

  // Active pads first; depleted pads remain visible below until user explicitly archives them
  const sorted = [...filtered].sort((a, b) => {
    const aDone = a.remainingSheets === 0 ? 1 : 0;
    const bDone = b.remainingSheets === 0 ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  const filteredRemainingTotal = filtered.reduce((sum, p) => sum + (p.remainingSheets || 0), 0);
  const filteredSpecialtyCount = filtered.filter((p) => p.paperType === 'specialty').length;

  const sizePillsHtml = [
    `<button type="button" class="pill ${viewState.sizeFilter === 'all' ? 'is-active' : ''}" data-paper-size="all">
      <span>${escapeHtml(t('common.all'))}</span>
    </button>`,
    ...PAPER_SIZES.map((sz) => `
      <button type="button" class="pill ${viewState.sizeFilter === sz ? 'is-active' : ''}" data-paper-size="${sz}">
        <span>${escapeHtml(getPaperSizeLabel(sz, '', true))}</span>
      </button>
    `)
  ].join('');

  const layoutPillsHtml = [
    `<button type="button" class="pill ${viewState.layoutFilter === 'all' ? 'is-active' : ''}" data-paper-layout="all">
      <span>${escapeHtml(t('common.all'))}</span>
    </button>`,
    ...PAPER_LAYOUTS.map((layout) => `
      <button type="button" class="pill ${viewState.layoutFilter === layout ? 'is-active' : ''}" data-paper-layout="${layout}">
        <span>${escapeHtml(getPaperLayoutLabel(layout))}</span>
      </button>
    `)
  ].join('');

  const typePillsHtml = [
    `<button type="button" class="pill ${viewState.typeFilter === 'all' ? 'is-active' : ''}" data-paper-type="all">
      <span>${escapeHtml(t('common.all'))}</span>
    </button>`,
    ...PAPER_TYPES.map((type) => `
      <button type="button" class="pill ${viewState.typeFilter === type ? 'is-active' : ''}" data-paper-type="${type}">
        <span>${escapeHtml(getPaperTypeLabel(type))}</span>
      </button>
    `)
  ].join('');

  let listHtml = '';
  if (papers.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.paper}</span>
        <h2 class="empty-title">${escapeHtml(t('papers.emptyTitle'))}</h2>
        <p class="empty-desc">${escapeHtml(t('papers.emptyDesc'))}</p>
        <button type="button" class="btn btn-primary" data-action="add-first-paper">
          ${ICONS.plus}
          <span>${escapeHtml(t('papers.addFirst'))}</span>
        </button>
      </div>
    `;
  } else if (sorted.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.paper}</span>
        <h2 class="empty-title">${escapeHtml(t('papers.noMatchTitle'))}</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-action="reset-paper-filters">
          ${escapeHtml(t('papers.resetFilter'))}
        </button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${sorted.map(renderPaperCard).join('')}</div>`;
  }

  const unitPad = t('papers.unitPad');
  const unitSheet = t('papers.unitSheet');

  container.innerHTML = `
    <div class="summary-strip" aria-label="${escapeHtml(t('nav.papers'))}">
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('papers.statMatched'))}</span>
        <span class="summary-value">${filtered.length}${unitPad ? `<small>${escapeHtml(unitPad)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('papers.statRemaining'))}</span>
        <span class="summary-value">${filteredRemainingTotal}${unitSheet ? `<small>${escapeHtml(unitSheet)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('papers.statSpecialty'))}</span>
        <span class="summary-value">${filteredSpecialtyCount}${unitPad ? `<small>${escapeHtml(unitPad)}</small>` : ''}</span>
      </div>
    </div>

    <div class="filter-panel">
      <div class="filter-group" role="group" aria-label="${escapeHtml(t('papers.filterSizeLabel'))}">
        <span class="filter-group-label">${escapeHtml(t('papers.filterSizeLabel'))}</span>
        ${sizePillsHtml}
      </div>
      <div class="filter-group" role="group" aria-label="${escapeHtml(t('papers.filterLayoutLabel'))}">
        <span class="filter-group-label">${escapeHtml(t('papers.filterLayoutLabel'))}</span>
        ${layoutPillsHtml}
      </div>
      <div class="filter-group" role="group" aria-label="${escapeHtml(t('papers.filterTypeLabel'))}">
        <span class="filter-group-label">${escapeHtml(t('papers.filterTypeLabel'))}</span>
        ${typePillsHtml}
      </div>
    </div>

    ${listHtml}
  `;

  bindPaperEvents(container);
}

function renderPaperCard(paper) {
  const isFinished = paper.remainingSheets <= 0;
  const isFull = paper.remainingSheets >= paper.totalSheets;
  const pct = paper.totalSheets > 0
    ? Math.max(0, Math.min(100, Math.round((paper.remainingSheets / paper.totalSheets) * 100)))
    : 0;

  const isSpecialty = paper.paperType === 'specialty';
  const sizeLabel = getPaperSizeLabel(paper.size, paper.customSize, true);
  const layoutLabel = getPaperLayoutLabel(paper.layout);
  const fillBarColor = isFinished
    ? 'var(--border-strong)'
    : isSpecialty
      ? 'var(--ink-primary)'
      : 'var(--ink-secondary)';

  return `
    <article class="paper-card ${isFinished ? 'is-depleted' : ''}" data-paper-id="${escapeHtml(paper.id)}">
      <div class="ink-top">
        <div>
          <h2 class="ink-name">${escapeHtml(paper.name)}</h2>
        </div>
        <div class="ink-badges">
          <span class="tag">${escapeHtml(sizeLabel)} · ${escapeHtml(layoutLabel)}</span>
          <span class="tag ${isSpecialty ? 'tag-specialty' : ''}">
            ${escapeHtml(getPaperTypeLabel(paper.paperType))}
          </span>
          ${isFinished ? `<span class="tag tag-finished">${escapeHtml(t('papers.badgeFinished'))}</span>` : ''}
        </div>
      </div>

      <div class="meter-row">
        <div class="meter-meta">
          <span>${escapeHtml(t('papers.sheetCount', { rem: paper.remainingSheets, total: paper.totalSheets }))}</span>
          <span>${pct}%</span>
        </div>
        <div class="meter-track" aria-label="${pct}%">
          <div class="meter-fill" style="width:${pct}%;background-color:${fillBarColor};"></div>
        </div>
      </div>

      <div class="paper-actions">
        <button
          type="button"
          class="btn btn-xs btn-primary btn-minus-one"
          data-action="paper-minus"
          data-id="${escapeHtml(paper.id)}"
          ${isFinished ? 'disabled' : ''}
        >
          ${escapeHtml(t('papers.btnMinusOne'))}
        </button>
        <button
          type="button"
          class="btn btn-xs btn-secondary btn-plus-one"
          data-action="paper-plus"
          data-id="${escapeHtml(paper.id)}"
          ${isFull ? 'disabled' : ''}
          aria-label="+1"
        >
          ${escapeHtml(t('papers.btnPlusOne'))}
        </button>
        ${
          isFinished
            ? `
              <button type="button" class="btn btn-xs btn-archive-done" data-action="archive-paper" data-id="${escapeHtml(paper.id)}">
                ${ICONS.medal}
                <span>${escapeHtml(t('papers.actionArchive'))}</span>
              </button>
            `
            : ''
        }
        <span class="ink-actions-spacer"></span>
        <button type="button" class="btn btn-xs btn-ghost" data-action="edit-paper" data-id="${escapeHtml(paper.id)}">
          ${escapeHtml(t('common.edit'))}
        </button>
        <button type="button" class="btn btn-xs btn-ghost" data-action="delete-paper" data-id="${escapeHtml(paper.id)}" style="color:var(--accent-danger);">
          ${escapeHtml(t('common.delete'))}
        </button>
      </div>
    </article>
  `;
}

function bindPaperEvents(container) {
  container.querySelectorAll('[data-paper-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.sizeFilter = btn.dataset.paperSize;
      renderPapersView(container);
    });
  });

  container.querySelectorAll('[data-paper-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.layoutFilter = btn.dataset.paperLayout;
      renderPapersView(container);
    });
  });

  container.querySelectorAll('[data-paper-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.typeFilter = btn.dataset.paperType;
      renderPapersView(container);
    });
  });

  const addFirst = container.querySelector('[data-action="add-first-paper"]');
  if (addFirst) {
    addFirst.addEventListener('click', () => openPaperModal(null));
  }

  const resetBtn = container.querySelector('[data-action="reset-paper-filters"]');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      viewState.sizeFilter = 'all';
      viewState.layoutFilter = 'all';
      viewState.typeFilter = 'all';
      renderPapersView(container);
    });
  }

  container.querySelectorAll('[data-action="paper-minus"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const updated = adjustPaperSheets(btn.dataset.id, -1);
      if (updated && updated.remainingSheets === 0) {
        showToast(t('papers.toastFinished', { name: updated.name }));
      }
    });
  });

  container.querySelectorAll('[data-action="paper-plus"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      adjustPaperSheets(btn.dataset.id, 1);
    });
  });

  container.querySelectorAll('[data-action="archive-paper"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const paper = (getState().papers || []).find((p) => p.id === btn.dataset.id);
      if (!paper) return;
      openConfirmModal({
        title: t('papers.confirmArchiveTitle'),
        message: t('papers.confirmArchiveMsg', { name: paper.name }),
        confirmLabel: t('papers.confirmArchiveBtn'),
        danger: false,
        onConfirm: () => {
          archiveFinishedPaper(paper.id);
          showToast(t('papers.toastArchived', { name: paper.name }));
        }
      });
    });
  });

  container.querySelectorAll('[data-action="edit-paper"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const paper = (getState().papers || []).find((p) => p.id === btn.dataset.id);
      if (paper) openPaperModal(paper);
    });
  });

  container.querySelectorAll('[data-action="delete-paper"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const paper = (getState().papers || []).find((p) => p.id === btn.dataset.id);
      if (!paper) return;
      openConfirmModal({
        title: t('papers.confirmDeleteTitle'),
        message: t('papers.confirmDeleteMsg', { name: paper.name }),
        confirmLabel: t('inv.confirmDeleteBtn'),
        danger: true,
        onConfirm: () => {
          deletePaper(paper.id);
          showToast(t('papers.toastDeleted', { name: paper.name }));
        }
      });
    });
  });
}
