// Achievements View: 7d/30d Consumption Digest, 2D Monochrome Milestone Badges, Hall of Finished, & Usage Log
import { ICONS } from '../constants.js';
import {
  getPaperLayoutLabel,
  getPaperSizeLabel,
  getPaperTypeLabel,
  t
} from '../i18n.js';
import {
  acknowledgeDigest,
  formatMl,
  getConsumptionDigest,
  getMilestoneBadges,
  getState,
  isDigestAcknowledged
} from '../store.js';
import { openItemHistoryModal } from './inkModal.js';
import { escapeHtml } from './toast.js';

const viewState = {
  periodDays: 7,   // 7 | 30
  logFilter: 'all' // 'all' | 'ink' | 'paper'
};

function formatDateYmd(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatSizeBreakdownKey(sizeKey, paperSizes) {
  if (sizeKey.startsWith('custom:')) {
    return sizeKey.slice('custom:'.length);
  }
  return getPaperSizeLabel(sizeKey, '', true, paperSizes);
}

export function renderAchievementsView(container) {
  const {
    archivedItems = [],
    consumptionLogs = [],
    paperSizes = [],
    paperLayouts = [],
    paperMaterials = []
  } = getState();
  const days = viewState.periodDays;
  const digest = getConsumptionDigest(days);
  const acked = isDigestAcknowledged(days);
  const badges = getMilestoneBadges();

  const finishedInks = archivedItems.filter((a) => a.category === 'ink');
  const finishedPapers = archivedItems.filter((a) => a.category === 'paper');

  const sizeChipsHtml = Object.entries(digest.paperBySize)
    .map(
      ([sizeKey, count]) =>
        `<span class="tag">${escapeHtml(formatSizeBreakdownKey(sizeKey, paperSizes))} · ${count} ${escapeHtml(t('papers.unitSheet'))}</span>`
    )
    .join('');

  const specialtyChipHtml = digest.specialtySheets > 0
    ? `<span class="tag tag-specialty">${escapeHtml(t('ach.statSpecialtySub', { n: digest.specialtySheets }))}</span>`
    : '';

  const digestMessage = digest.hasActivity
    ? t('ach.congratsActive', { days, ml: formatMl(digest.inkMl), sheets: digest.paperSheets })
    : t('ach.congratsIdle', { days });

  const ackLabel = days === 30 ? t('ach.markReviewedMonth') : t('ach.markReviewedWeek');
  const ackedLabel = days === 30 ? t('ach.reviewedMonth') : t('ach.reviewedWeek');

  const unitSheet = t('papers.unitSheet');
  const unitItem = t('ach.unitItem');

  const filteredLogs = consumptionLogs
    .filter((l) => viewState.logFilter === 'all' || l.category === viewState.logFilter)
    .slice(0, 30);

  container.innerHTML = `
    <!-- 7d / 30d Milestone Digest Card -->
    <section class="digest-card" aria-label="${escapeHtml(t('ach.digestTitle'))}">
      <div class="digest-header">
        <h2 class="panel-title">${ICONS.calendar}<span>${escapeHtml(t('ach.digestTitle'))}</span></h2>
        <div class="digest-toggle" role="tablist">
          <button type="button" class="digest-toggle-btn ${days === 7 ? 'is-active' : ''}" data-digest-days="7">
            ${escapeHtml(t('ach.period7'))}
          </button>
          <button type="button" class="digest-toggle-btn ${days === 30 ? 'is-active' : ''}" data-digest-days="30">
            ${escapeHtml(t('ach.period30'))}
          </button>
        </div>
      </div>

      <p class="digest-message">${escapeHtml(digestMessage)}</p>

      <div class="summary-strip">
        <div class="summary-cell">
          <span class="summary-label">${escapeHtml(t('ach.statInkUsed'))}</span>
          <span class="summary-value">${formatMl(digest.inkMl)}<small>ml</small></span>
          <span class="form-hint">${escapeHtml(t('ach.statInkFills', { n: digest.inkFills }))}</span>
        </div>
        <div class="summary-cell">
          <span class="summary-label">${escapeHtml(t('ach.statPaperUsed'))}</span>
          <span class="summary-value">${digest.paperSheets}${unitSheet ? `<small>${escapeHtml(unitSheet)}</small>` : ''}</span>
        </div>
        <div class="summary-cell">
          <span class="summary-label">${escapeHtml(t('ach.statNewlyDone'))}</span>
          <span class="summary-value">${digest.archivedCount}${unitItem ? `<small>${escapeHtml(unitItem)}</small>` : ''}</span>
        </div>
      </div>

      ${
        sizeChipsHtml || specialtyChipHtml
          ? `<div class="digest-breakdown">${sizeChipsHtml}${specialtyChipHtml}</div>`
          : ''
      }

      <div class="digest-footer">
        <span class="form-hint"></span>
        ${
          acked
            ? `<span class="tag tag-inked">${escapeHtml(ackedLabel)}</span>`
            : `<button type="button" class="btn btn-xs btn-secondary" data-action="ack-digest">${escapeHtml(ackLabel)}</button>`
        }
      </div>
    </section>

    <!-- Pure 2D Monochrome Milestone Badges -->
    <section class="hall-block" aria-label="${escapeHtml(t('ach.badgesTitle'))}">
      <h2 class="section-heading">
        <span>${escapeHtml(t('ach.badgesTitle'))}</span>
        <span class="form-hint">${badges.filter((b) => b.unlocked).length} / ${badges.length}</span>
      </h2>
      <div class="badge-grid">
        ${badges
          .map(
            (b) => `
          <div class="badge-card ${b.unlocked ? '' : 'is-locked'}">
            <div class="badge-top">
              <span class="badge-icon">${ICONS[b.icon] || ICONS.medal}</span>
              <span class="tag ${b.unlocked ? 'tag-inked' : ''}">
                ${escapeHtml(b.unlocked ? t('ach.badgeUnlocked') : t('ach.badgeLocked'))}
              </span>
            </div>
            <h3 class="badge-title">${escapeHtml(t(`ach.badge.${b.id}.title`))}</h3>
            <p class="badge-desc">${escapeHtml(t(`ach.badge.${b.id}.desc`))}</p>
          </div>
        `
          )
          .join('')}
      </div>
    </section>

    <!-- Hall of Finished: Inks & Papers -->
    <section class="hall-block" aria-label="${escapeHtml(t('ach.hallTitle'))}">
      <h2 class="section-heading">
        <span>${escapeHtml(t('ach.hallInks'))}</span>
        <span class="form-hint">${finishedInks.length}</span>
      </h2>
      ${
        finishedInks.length === 0
          ? `<p class="panel-desc">${escapeHtml(t('ach.hallEmptyInks'))}</p>`
          : `<div class="card-list">${finishedInks.map(renderFinishedInkCard).join('')}</div>`
      }
    </section>

    <section class="hall-block" aria-label="${escapeHtml(t('ach.hallPapers'))}">
      <h2 class="section-heading">
        <span>${escapeHtml(t('ach.hallPapers'))}</span>
        <span class="form-hint">${finishedPapers.length}</span>
      </h2>
      ${
        finishedPapers.length === 0
          ? `<p class="panel-desc">${escapeHtml(t('ach.hallEmptyPapers'))}</p>`
          : `<div class="card-list">${finishedPapers.map((item) => renderFinishedPaperCard(item, paperSizes, paperLayouts, paperMaterials)).join('')}</div>`
      }
    </section>

    <!-- Usage Log (Consumption Logs) -->
    <section class="hall-block" aria-label="${escapeHtml(t('ach.logsTitle'))}">
      <h2 class="section-heading">
        <span>${escapeHtml(t('ach.logsTitle'))}</span>
        <span class="form-hint">${consumptionLogs.length}</span>
      </h2>
      <div class="filter-pills">
        <button type="button" class="pill ${viewState.logFilter === 'all' ? 'is-active' : ''}" data-log-filter="all">
          <span>${escapeHtml(t('ach.logsAll'))}</span>
        </button>
        <button type="button" class="pill ${viewState.logFilter === 'ink' ? 'is-active' : ''}" data-log-filter="ink">
          <span>${escapeHtml(t('ach.logsInk'))}</span>
        </button>
        <button type="button" class="pill ${viewState.logFilter === 'paper' ? 'is-active' : ''}" data-log-filter="paper">
          <span>${escapeHtml(t('ach.logsPaper'))}</span>
        </button>
      </div>
      ${
        filteredLogs.length === 0
          ? `<p class="panel-desc">${escapeHtml(t('ach.logsEmpty'))}</p>`
          : `<div class="log-list">${filteredLogs.map((log) => renderUsageLogRow(log, paperSizes, paperMaterials)).join('')}</div>`
      }
    </section>
  `;

  bindAchievementsEvents(container);
}

function renderFinishedInkCard(item) {
  return `
    <button type="button" class="finished-card" data-open-history="${escapeHtml(item.id)}">
      <span class="finished-swatch" style="background-color:${escapeHtml(item.hex)};"></span>
      <span class="finished-body">
        <span class="finished-name">${escapeHtml(item.brand)} · ${escapeHtml(item.name)}</span>
        <span class="finished-meta">
          <span class="tag">${formatMl(item.capacityMl)} ml</span>
          <span class="finished-date">${escapeHtml(t('ach.archivedOn', { date: formatDateYmd(item.archivedAt) }))}</span>
        </span>
      </span>
      <span class="form-hint">${escapeHtml(t('ach.viewHistoryHint'))}</span>
    </button>
  `;
}

function renderFinishedPaperCard(item, paperSizes, paperLayouts, paperMaterials) {
  const sizeLabel = getPaperSizeLabel(item.size, item.customSize, true, paperSizes);
  const layoutLabel = getPaperLayoutLabel(item.layout, paperLayouts);
  const typeLabel = getPaperTypeLabel(item.paperType, paperMaterials);
  const isSpecialty = item.paperType !== 'daily';

  return `
    <button type="button" class="finished-card" data-open-history="${escapeHtml(item.id)}">
      <span class="finished-paper-icon" aria-hidden="true">${ICONS.paper}</span>
      <span class="finished-body">
        <span class="finished-name">${escapeHtml(item.name)}</span>
        <span class="finished-meta">
          <span class="tag">${escapeHtml(sizeLabel)} · ${escapeHtml(layoutLabel)}</span>
          <span class="tag ${isSpecialty ? 'tag-specialty' : ''}">${escapeHtml(typeLabel)}</span>
          <span class="tag">${item.totalSheets} ${escapeHtml(t('papers.unitSheet'))}</span>
          <span class="finished-date">${escapeHtml(t('ach.archivedOn', { date: formatDateYmd(item.archivedAt) }))}</span>
        </span>
      </span>
      <span class="form-hint">${escapeHtml(t('ach.viewHistoryHint'))}</span>
    </button>
  `;
}

function renderUsageLogRow(log, paperSizes, paperMaterials) {
  const isInk = log.category === 'ink';
  const leftIcon = isInk
    ? `<span class="log-swatch" style="background-color:${escapeHtml(log.meta?.hex || '#2F3E4E')};"></span>`
    : `<span class="log-paper-icon">${ICONS.paper}</span>`;

  let subMeta = formatDateYmd(log.timestamp);
  if (isInk && log.meta?.pen) {
    subMeta += ` · ${log.meta.pen}`;
  } else if (!isInk && log.meta?.size) {
    subMeta += ` · ${getPaperSizeLabel(log.meta.size, log.meta.customSize, true, paperSizes)} · ${getPaperTypeLabel(log.meta.paperType, paperMaterials)}`;
  }

  const amountStr = isInk
    ? `${log.delta > 0 ? '-' : '+'}${formatMl(Math.abs(log.delta))} ml`
    : `${log.delta > 0 ? '-' : '+'}${Math.abs(log.delta)} ${t('papers.unitSheet')}`;

  return `
    <div class="log-item">
      ${leftIcon}
      <div class="log-main">
        <div class="log-line">${escapeHtml(log.itemName)}</div>
        <div class="log-date">${escapeHtml(subMeta)}</div>
      </div>
      <span class="log-amount">${escapeHtml(amountStr)}</span>
    </div>
  `;
}

function bindAchievementsEvents(container) {
  container.querySelectorAll('[data-digest-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.periodDays = Number(btn.dataset.digestDays) === 30 ? 30 : 7;
      renderAchievementsView(container);
    });
  });

  const ackBtn = container.querySelector('[data-action="ack-digest"]');
  if (ackBtn) {
    ackBtn.addEventListener('click', () => {
      acknowledgeDigest(viewState.periodDays);
    });
  }

  container.querySelectorAll('[data-log-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.logFilter = btn.dataset.logFilter;
      renderAchievementsView(container);
    });
  });

  container.querySelectorAll('[data-open-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = (getState().archivedItems || []).find((a) => a.id === btn.dataset.openHistory);
      if (item) openItemHistoryModal(item);
    });
  });
}
