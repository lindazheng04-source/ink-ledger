// Hold List View: Neutral 30-Day Hold Timer & Automatic Same-Family Owned Ink Comparison
import { COOLDOWN_DAYS, ICONS } from '../constants.js';
import { getFamilyLabel, getInkTraitLabel, t } from '../i18n.js';
import {
  extendWishlistCooldown,
  extinguishWishlistItem,
  formatMl,
  getCooldownStatus,
  getSameFamilyOwnedInks,
  getState
} from '../store.js';
import { openConfirmModal, openPromoteModal, openWishlistModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

export function renderSameFamilyCompareHtml(familyId, targetHex) {
  const { inkColors = [] } = getState();
  const familyLabel = getFamilyLabel(familyId, inkColors);
  const owned = getSameFamilyOwnedInks(familyId, targetHex);

  if (owned.length === 0) {
    return `
      <div class="compare-box">
        <div class="compare-title">
          <span>${escapeHtml(t('hold.compareNoneTitle', { family: familyLabel }))}</span>
        </div>
        <p class="compare-summary">${escapeHtml(t('hold.compareNoneDesc', { days: COOLDOWN_DAYS }))}</p>
      </div>
    `;
  }

  const totalMl = formatMl(owned.reduce((acc, i) => acc + i.remainingMl, 0));

  return `
    <div class="compare-box has-overlap">
      <div class="compare-title">
        <span>${escapeHtml(t('hold.compareHasTitle', { n: owned.length, family: familyLabel }))}</span>
      </div>
      <p class="compare-summary">${escapeHtml(t('hold.compareHasDesc', { ml: totalMl }))}</p>
      <div class="compare-grid">
        ${owned
          .map(
            (ink) => `
          <div class="compare-pair">
            <div class="swatch-split" title="${escapeHtml(targetHex)} / ${escapeHtml(ink.hex)}">
              <span style="background-color:${escapeHtml(targetHex)};"></span>
              <span style="background-color:${escapeHtml(ink.hex)};"></span>
            </div>
            <div class="compare-info">
              <div class="compare-ink-name">${escapeHtml(ink.brand)} · ${escapeHtml(ink.name)}</div>
              <div class="compare-ink-meta">${escapeHtml(t('hold.compareMeta', { hex: ink.hex, pct: ink.remainingPct, ml: formatMl(ink.remainingMl) }))}</div>
            </div>
            ${ink.similarityKey ? `<span class="similarity-note">${escapeHtml(t(ink.similarityKey))}</span>` : ''}
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

export function renderWishlistView(container) {
  const { wishlist, stats } = getState();
  const now = Date.now();

  const evaluated = wishlist.map((item) => ({
    item,
    status: getCooldownStatus(item, now)
  }));

  const readyCount = evaluated.filter((e) => e.status.isReady).length;
  const holdingCount = evaluated.length - readyCount;

  evaluated.sort((a, b) => {
    if (a.status.isReady !== b.status.isReady) return a.status.isReady ? -1 : 1;
    return a.status.remainingMs - b.status.remainingMs;
  });

  let listHtml = '';
  if (evaluated.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.hourglass}</span>
        <h2 class="empty-title">${escapeHtml(t('hold.emptyTitle'))}</h2>
        <p class="empty-desc">${escapeHtml(t('hold.emptyDesc', { days: COOLDOWN_DAYS }))}</p>
        <button type="button" class="btn btn-primary" data-action="add-wishlist">
          ${ICONS.plus}
          <span>${escapeHtml(t('hold.addFirst'))}</span>
        </button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${evaluated.map(renderWishCard).join('')}</div>`;
  }

  const unitBottle = t('hold.unitBottle');

  container.innerHTML = `
    <div class="summary-strip" aria-label="${escapeHtml(t('nav.wishlist'))}">
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('hold.statHolding'))}</span>
        <span class="summary-value">${holdingCount}${unitBottle ? `<small>${escapeHtml(unitBottle)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('hold.statReady'))}</span>
        <span class="summary-value">${readyCount}${unitBottle ? `<small>${escapeHtml(unitBottle)}</small>` : ''}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('hold.statPassed'))}</span>
        <span class="summary-value">${stats?.extinguishedCount || 0}${unitBottle ? `<small>${escapeHtml(unitBottle)}</small>` : ''}</span>
      </div>
    </div>

    ${listHtml}
  `;

  bindWishlistEvents(container);
}

function renderWishCard({ item, status }) {
  const { inkColors = [], inkTraits = [] } = getState();
  const familyLabel = getFamilyLabel(item.family, inkColors);
  const traitBadgesHtml = (item.traits || [])
    .map((tid) => getInkTraitLabel(tid, inkTraits))
    .filter(Boolean)
    .map((label) => `<span class="tag tag-trait">${escapeHtml(label)}</span>`)
    .join('');
  const countdownText = status.isReady
    ? t('hold.countdownReady', { days: COOLDOWN_DAYS })
    : status.remainingDays <= 1 && status.remainingHours < 24
      ? t('hold.countdownHours', { hours: status.remainingHours })
      : t('hold.countdownDays', { days: status.remainingDays });

  return `
    <article class="wish-card" data-wish-id="${escapeHtml(item.id)}">
      <div class="wish-header">
        <div class="swatch-block">
          <div class="swatch-chip" style="background-color:${escapeHtml(item.hex)};"></div>
          <span class="swatch-hex">${escapeHtml(item.hex)}</span>
        </div>
        <div class="ink-body">
          <div class="ink-top">
            <div>
              <div class="ink-brand">${escapeHtml(item.brand)}</div>
              <h2 class="ink-name">${escapeHtml(item.name)}</h2>
            </div>
            <div class="ink-badges">
              <span class="tag">${escapeHtml(familyLabel)}</span>
              ${traitBadgesHtml}
              <span class="tag ${status.isReady ? 'tag-ready' : 'tag-cooldown'}">
                ${escapeHtml(status.isReady ? t('hold.badgeReady') : t('hold.badgeHolding'))}
              </span>
            </div>
          </div>
          ${item.note ? `<p class="ink-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
      </div>

      <div class="cooldown-box ${status.isReady ? 'is-ready' : ''}">
        <div class="cooldown-top">
          <span class="cooldown-days">
            ${ICONS.hourglass}
            <span>${escapeHtml(countdownText)}</span>
          </span>
          <span class="cooldown-date">
            ${escapeHtml(status.isReady ? t('hold.unlockedOn', { date: status.unlockDateStr }) : t('hold.unlocksOn', { date: status.unlockDateStr }))}
          </span>
        </div>
        <div class="meter-track">
          <div
            class="meter-fill"
            style="width:${status.progressPercent}%;background-color:${status.isReady ? 'var(--accent-ready)' : 'var(--accent-cooldown)'};"
          ></div>
        </div>
      </div>

      ${renderSameFamilyCompareHtml(item.family, item.hex)}

      <div class="ink-actions">
        <button type="button" class="btn btn-xs btn-secondary" data-action="extinguish" data-id="${escapeHtml(item.id)}">
          ${escapeHtml(t('hold.actionPass'))}
        </button>
        <span class="ink-actions-spacer"></span>
        ${
          status.isReady
            ? `
              <button type="button" class="btn btn-xs btn-ghost" data-action="extend" data-id="${escapeHtml(item.id)}">
                ${escapeHtml(t('hold.actionExtend', { days: COOLDOWN_DAYS }))}
              </button>
              <button type="button" class="btn btn-xs btn-primary" data-action="promote" data-id="${escapeHtml(item.id)}">
                ${escapeHtml(t('hold.actionPromote'))}
              </button>
            `
            : `
              <button type="button" class="btn btn-xs btn-secondary" disabled>
                ${ICONS.lock}
                <span>${escapeHtml(t('hold.actionLocked', { days: status.remainingDays }))}</span>
              </button>
            `
        }
      </div>
    </article>
  `;
}

function bindWishlistEvents(container) {
  const addBtn = container.querySelector('[data-action="add-wishlist"]');
  if (addBtn) {
    addBtn.addEventListener('click', () => openWishlistModal());
  }

  container.querySelectorAll('[data-action="extinguish"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getState().wishlist.find((w) => w.id === btn.dataset.id);
      if (!item) return;
      openConfirmModal({
        title: t('hold.confirmPassTitle'),
        message: t('hold.confirmPassMsg', { brand: item.brand, name: item.name }),
        confirmLabel: t('hold.confirmPassBtn'),
        danger: false,
        onConfirm: () => {
          extinguishWishlistItem(item.id);
          showToast(t('hold.toastPassed', { name: item.name }));
        }
      });
    });
  });

  container.querySelectorAll('[data-action="extend"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      extendWishlistCooldown(btn.dataset.id);
      showToast(t('hold.toastExtended', { days: COOLDOWN_DAYS }));
    });
  });

  container.querySelectorAll('[data-action="promote"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getState().wishlist.find((w) => w.id === btn.dataset.id);
      if (item) openPromoteModal(item);
    });
  });
}
