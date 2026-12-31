// Inventory View: Ink Stock, Custom Color-Family & Trait Filtering, Anti-Misclick Archive, & Weekly Digest Banner
import { ICONS } from '../constants.js';
import { getFamilyLabel, getInkTraitLabel, t } from '../i18n.js';
import {
  acknowledgeDigest,
  archiveFinishedInk,
  deleteInk,
  formatMl,
  formatPenDisplayName,
  getConsumptionDigest,
  getInventoryStats,
  getPensUsingInk,
  getState,
  isDigestAcknowledged,
  loadSampleDataset,
  uninkAllPensForInk
} from '../store.js';
import {
  openConfirmModal,
  openInkColorsModal,
  openInkModal,
  openInkTraitsModal,
  openInkingModal
} from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

const viewState = {
  familyFilter: 'all', // 'all' | 'inked' | familyId
  traitFilter: 'all',  // 'all' | traitId
  searchQuery: ''
};

export function renderInventoryView(container) {
  const { inks, inkColors = [], inkTraits = [] } = getState();
  if (
    viewState.familyFilter !== 'all' &&
    viewState.familyFilter !== 'inked' &&
    !inkColors.some((c) => c.id === viewState.familyFilter)
  ) {
    viewState.familyFilter = 'all';
  }
  if (
    viewState.traitFilter !== 'all' &&
    !inkTraits.some((tr) => tr.id === viewState.traitFilter)
  ) {
    viewState.traitFilter = 'all';
  }
  const stats = getInventoryStats();
  const digest7 = getConsumptionDigest(7);
  const showDigestBanner = digest7.hasActivity && !isDigestAcknowledged(7);

  const familyCounts = {};
  const traitCounts = {};
  for (const ink of inks) {
    familyCounts[ink.family] = (familyCounts[ink.family] || 0) + 1;
    for (const tid of ink.traits || []) {
      traitCounts[tid] = (traitCounts[tid] || 0) + 1;
    }
  }

  const q = viewState.searchQuery.trim().toLowerCase();
  const filtered = inks.filter((ink) => {
    const pensUsing = getPensUsingInk(ink.id);
    const isCurrentlyInked = ink.isInked || pensUsing.length > 0;

    if (viewState.familyFilter === 'inked' && !isCurrentlyInked) return false;
    if (
      viewState.familyFilter !== 'all' &&
      viewState.familyFilter !== 'inked' &&
      ink.family !== viewState.familyFilter
    ) {
      return false;
    }
    if (
      viewState.traitFilter !== 'all' &&
      !(Array.isArray(ink.traits) && ink.traits.includes(viewState.traitFilter))
    ) {
      return false;
    }
    if (q) {
      const penNames = pensUsing.map(formatPenDisplayName).join(' ');
      const traitNames = (ink.traits || []).map((tid) => getInkTraitLabel(tid, inkTraits)).join(' ');
      const hay = `${ink.brand} ${ink.name} ${ink.note} ${ink.hex} ${penNames} ${traitNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const pillsHtml = [
    `<button type="button" class="pill ${viewState.familyFilter === 'all' ? 'is-active' : ''}" data-filter="all">
      <span>${escapeHtml(t('common.all'))}</span>
      <span class="pill-count">${inks.length}</span>
    </button>`,
    `<button type="button" class="pill ${viewState.familyFilter === 'inked' ? 'is-active' : ''}" data-filter="inked">
      <span style="display:inline-flex;width:12px;height:12px;">${ICONS.nib}</span>
      <span>${escapeHtml(t('inv.filterInked'))}</span>
      <span class="pill-count">${stats.inkedCount}</span>
    </button>`,
    ...inkColors.map((f) => {
      const count = familyCounts[f.id] || 0;
      const isActive = viewState.familyFilter === f.id;
      return `<button type="button" class="pill ${isActive ? 'is-active' : ''}" data-filter="${escapeHtml(f.id)}">
        <span class="pill-dot" style="background-color:${escapeHtml(f.hex || '#7D7870')};"></span>
        <span>${escapeHtml(getFamilyLabel(f.id, inkColors))}</span>
        <span class="pill-count">${count}</span>
      </button>`;
    }),
    `<button type="button" class="pill-manage" id="manage-ink-colors-btn" data-action="manage-ink-colors">
      ${ICONS.sliders}
      <span>${escapeHtml(t('inv.manageColors'))}</span>
    </button>`
  ].join('');

  const traitPillsHtml = [
    `<button type="button" class="pill ${viewState.traitFilter === 'all' ? 'is-active' : ''}" data-trait-filter="all">
      <span>${escapeHtml(t('common.all'))}</span>
    </button>`,
    ...inkTraits.map((tr) => {
      const count = traitCounts[tr.id] || 0;
      const isActive = viewState.traitFilter === tr.id;
      return `<button type="button" class="pill ${isActive ? 'is-active' : ''}" data-trait-filter="${escapeHtml(tr.id)}">
        <span>${escapeHtml(getInkTraitLabel(tr.id, inkTraits))}</span>
        <span class="pill-count">${count}</span>
      </button>`;
    }),
    `<button type="button" class="pill-manage" id="manage-ink-traits-btn" data-action="manage-ink-traits">
      ${ICONS.sliders}
      <span>${escapeHtml(t('inv.manageTraits'))}</span>
    </button>`
  ].join('');

  let listHtml = '';
  if (inks.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.nib}</span>
        <h2 class="empty-title">${escapeHtml(t('inv.emptyTitle'))}</h2>
        <p class="empty-desc">${escapeHtml(t('inv.emptyDesc'))}</p>
        <div class="panel-actions" style="justify-content:center;">
          <button type="button" class="btn btn-primary" data-action="add-first-ink">
            ${ICONS.plus}
            <span>${escapeHtml(t('inv.addFirst'))}</span>
          </button>
          <button type="button" class="btn btn-secondary" data-action="load-sample">
            <span>${escapeHtml(t('common.loadSample'))}</span>
          </button>
        </div>
      </div>
    `;
  } else if (filtered.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.bottle}</span>
        <h2 class="empty-title">${escapeHtml(t('inv.noMatchTitle'))}</h2>
        <p class="empty-desc">${escapeHtml(t('inv.noMatchDesc'))}</p>
        <button type="button" class="btn btn-secondary btn-sm" data-action="reset-filters">${escapeHtml(t('inv.resetFilter'))}</button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${filtered.map((ink) => renderInkCard(ink, inkColors, inkTraits)).join('')}</div>`;
  }

  const digestBannerHtml = showDigestBanner
    ? `
      <div class="digest-banner" role="region" aria-label="${escapeHtml(t('ach.digestTitle'))}">
        <p class="digest-banner-text">
          ${escapeHtml(t('ach.congratsActive', { days: 7, ml: formatMl(digest7.inkMl), sheets: digest7.paperSheets }))}
        </p>
        <div class="digest-banner-actions">
          <button type="button" class="btn btn-xs btn-secondary" data-action="goto-achievements">
            ${ICONS.medal}
            <span>${escapeHtml(t('ach.bannerCta'))}</span>
          </button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="ack-week-banner">
            ${escapeHtml(t('ach.markReviewedWeek'))}
          </button>
        </div>
      </div>
    `
    : '';

  const unitBottle = t('inv.unitBottle');
  const unitColor = t('inv.unitColor');

  container.innerHTML = `
    ${digestBannerHtml}

    <div class="summary-strip" aria-label="${escapeHtml(t('nav.inventory'))}">
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('inv.statBottles'))}</span>
        <span class="summary-value">${stats.totalBottles}${unitBottle ? `<small>${escapeHtml(unitBottle)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('inv.statInked'))}</span>
        <span class="summary-value">${stats.inkedCount}${unitColor ? `<small>${escapeHtml(unitColor)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('inv.statRemaining'))}</span>
        <span class="summary-value">${formatMl(stats.totalRemainingMl)}<small>ml</small></span>
      </div>
    </div>

    <div class="filter-panel">
      <div class="search-row">
        <input
          type="search"
          class="input-field"
          id="inventory-search"
          placeholder="${escapeHtml(t('inv.searchPlaceholder'))}"
          value="${escapeHtml(viewState.searchQuery)}"
          aria-label="${escapeHtml(t('inv.searchPlaceholder'))}"
        >
      </div>
      <div class="filter-pills" role="group">
        ${pillsHtml}
      </div>
      <div class="filter-group" role="group" aria-label="${escapeHtml(t('inv.filterTraitLabel'))}">
        <span class="filter-group-label">${escapeHtml(t('inv.filterTraitLabel'))}</span>
        ${traitPillsHtml}
      </div>
    </div>

    ${listHtml}
  `;

  bindInventoryEvents(container);
}

function renderInkCard(ink, inkColors, inkTraits) {
  const familyLabel = getFamilyLabel(ink.family, inkColors);
  const traitBadgesHtml = (ink.traits || [])
    .map((tid) => getInkTraitLabel(tid, inkTraits))
    .filter(Boolean)
    .map((label) => `<span class="tag tag-trait">${escapeHtml(label)}</span>`)
    .join('');
  const pensUsing = getPensUsingInk(ink.id);
  const isCurrentlyInked = ink.isInked || pensUsing.length > 0;
  const remainingMl = Number.isFinite(Number(ink.remainingMl))
    ? ink.remainingMl
    : (ink.capacityMl * ink.remainingPct) / 100;
  const isFinished = remainingMl <= 0;

  const linkedPensHtml = pensUsing.length
    ? `
      <div class="inked-pens-row">
        ${pensUsing
          .map(
            (pen) => `
          <span class="pen-chip" title="${escapeHtml(t('pens.capTag', { ml: formatMl(pen.fillCapacityMl) }))}">
            ${ICONS.nib}
            <span>${escapeHtml(formatPenDisplayName(pen))}</span>
          </span>
        `
          )
          .join('')}
      </div>
    `
    : '';

  return `
    <article class="ink-card ${isFinished ? 'is-depleted' : ''}" data-ink-id="${escapeHtml(ink.id)}">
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
            ${traitBadgesHtml}
            ${
              isCurrentlyInked
                ? `<span class="tag tag-inked">${ICONS.nib}<span>${escapeHtml(t('inv.badgeInked'))}</span></span>`
                : ''
            }
            ${
              isFinished
                ? `<span class="tag tag-finished">${escapeHtml(t('inv.badgeFinished'))}</span>`
                : ''
            }
          </div>
        </div>

        ${linkedPensHtml}

        <div class="meter-row">
          <div class="meter-meta">
            <span>${escapeHtml(t('inv.volumeMeta', { cap: formatMl(ink.capacityMl), rem: formatMl(remainingMl) }))}</span>
            <span>${ink.remainingPct}%</span>
          </div>
          <div class="meter-track" aria-label="${ink.remainingPct}%">
            <div class="meter-fill" style="width:${ink.remainingPct}%;background-color:${escapeHtml(ink.hex)};"></div>
          </div>
        </div>

        ${ink.note ? `<p class="ink-note">${escapeHtml(ink.note)}</p>` : ''}

        <div class="ink-actions">
          ${
            isFinished
              ? `
                <button type="button" class="btn btn-xs btn-archive-done" data-action="archive-ink" data-id="${escapeHtml(ink.id)}">
                  ${ICONS.medal}
                  <span>${escapeHtml(t('inv.actionArchive'))}</span>
                </button>
              `
              : `
                <button type="button" class="btn btn-xs btn-secondary" data-action="record-inking" data-id="${escapeHtml(ink.id)}">
                  ${ICONS.drop}
                  <span>${escapeHtml(t('inv.actionInking'))}</span>
                </button>
              `
          }
          ${
            isCurrentlyInked
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="clear-inked" data-id="${escapeHtml(ink.id)}">${escapeHtml(t('inv.actionClearInked'))}</button>`
              : ''
          }
          <span class="ink-actions-spacer"></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="edit-ink" data-id="${escapeHtml(ink.id)}">${escapeHtml(t('common.edit'))}</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="delete-ink" data-id="${escapeHtml(ink.id)}" style="color:var(--accent-danger);">${escapeHtml(t('common.delete'))}</button>
        </div>
      </div>
    </article>
  `;
}

function bindInventoryEvents(container) {
  const gotoAch = container.querySelector('[data-action="goto-achievements"]');
  if (gotoAch) {
    gotoAch.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('ink-ledger:switch-tab', { detail: 'achievements' }));
    });
  }

  const ackBanner = container.querySelector('[data-action="ack-week-banner"]');
  if (ackBanner) {
    ackBanner.addEventListener('click', () => {
      acknowledgeDigest(7);
    });
  }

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

  container.querySelectorAll('[data-trait-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.traitFilter = btn.dataset.traitFilter;
      renderInventoryView(container);
    });
  });

  container.querySelectorAll('[data-action="manage-ink-colors"]').forEach((btn) => {
    btn.addEventListener('click', () => openInkColorsModal());
  });

  container.querySelectorAll('[data-action="manage-ink-traits"]').forEach((btn) => {
    btn.addEventListener('click', () => openInkTraitsModal());
  });

  const addFirst = container.querySelector('[data-action="add-first-ink"]');
  if (addFirst) {
    addFirst.addEventListener('click', () => openInkModal(null));
  }

  const loadSample = container.querySelector('[data-action="load-sample"]');
  if (loadSample) {
    loadSample.addEventListener('click', () => {
      loadSampleDataset();
      showToast(t('data.toastSampleLoaded'));
    });
  }

  const resetBtn = container.querySelector('[data-action="reset-filters"]');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      viewState.familyFilter = 'all';
      viewState.traitFilter = 'all';
      viewState.searchQuery = '';
      renderInventoryView(container);
    });
  }

  container.querySelectorAll('[data-action="record-inking"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openInkingModal({ inkId: btn.dataset.id });
    });
  });

  container.querySelectorAll('[data-action="archive-ink"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ink = getState().inks.find((i) => i.id === btn.dataset.id);
      if (!ink) return;
      openConfirmModal({
        title: t('inv.confirmArchiveTitle'),
        message: t('inv.confirmArchiveMsg', { brand: ink.brand, name: ink.name }),
        confirmLabel: t('inv.confirmArchiveBtn'),
        danger: false,
        onConfirm: () => {
          archiveFinishedInk(ink.id);
          showToast(t('inv.toastArchived', { name: ink.name }));
        }
      });
    });
  });

  container.querySelectorAll('[data-action="clear-inked"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ink = getState().inks.find((i) => i.id === btn.dataset.id);
      if (!ink) return;
      uninkAllPensForInk(ink.id);
      showToast(t('inv.toastClearedInked', { name: ink.name }));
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
        title: t('inv.confirmDeleteTitle'),
        message: t('inv.confirmDeleteMsg', { brand: ink.brand, name: ink.name }),
        confirmLabel: t('inv.confirmDeleteBtn'),
        danger: true,
        onConfirm: () => {
          deleteInk(ink.id);
          showToast(t('inv.toastDeleted', { name: ink.name }));
        }
      });
    });
  });
}
