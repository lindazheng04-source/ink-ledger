// Wishlist View: 30-Day Anti-Impulse Cooldown & Automatic Same-Family Owned Ink Comparison
import { COOLDOWN_DAYS, FAMILY_MAP, ICONS } from '../constants.js';
import {
  extendWishlistCooldown,
  extinguishWishlistItem,
  getCooldownStatus,
  getSameFamilyOwnedInks,
  getState
} from '../store.js';
import { openConfirmModal, openPromoteModal, openWishlistModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

export function renderSameFamilyCompareHtml(familyId, targetHex) {
  const familyLabel = FAMILY_MAP[familyId]?.label || '此色系';
  const owned = getSameFamilyOwnedInks(familyId, targetHex);

  if (owned.length === 0) {
    return `
      <div class="compare-box">
        <div class="compare-title">
          <span>同色系比對 · 尚未持有「${escapeHtml(familyLabel)}」</span>
        </div>
        <p class="compare-summary">墨水庫中目前沒有同色系收藏，但仍建議經過 ${COOLDOWN_DAYS} 天冷靜期確認是否真的需要。</p>
      </div>
    `;
  }

  const totalMl = Math.round(owned.reduce((acc, i) => acc + i.remainingMl, 0) * 10) / 10;

  return `
    <div class="compare-box has-overlap">
      <div class="compare-title">
        <span>防囤貨提醒 · 你已擁有 ${owned.length} 瓶「${escapeHtml(familyLabel)}」</span>
      </div>
      <p class="compare-summary">同色系庫存合計尚餘約 ${totalMl} ml。以下左側為想買的新色，右側為你已擁有的墨水：</p>
      <div class="compare-grid">
        ${owned
          .map(
            (ink) => `
          <div class="compare-pair">
            <div class="swatch-split" title="左：欲購 ${escapeHtml(targetHex)} / 右：已有 ${escapeHtml(ink.hex)}">
              <span style="background-color:${escapeHtml(targetHex)};"></span>
              <span style="background-color:${escapeHtml(ink.hex)};"></span>
            </div>
            <div class="compare-info">
              <div class="compare-ink-name">${escapeHtml(ink.brand)} · ${escapeHtml(ink.name)}</div>
              <div class="compare-ink-meta">${escapeHtml(ink.hex)} · 剩餘 ${ink.remainingPct}% (${ink.remainingMl} ml)</div>
            </div>
            ${ink.similarityLabel ? `<span class="similarity-note">${escapeHtml(ink.similarityLabel)}</span>` : ''}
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
  const coolingCount = evaluated.length - readyCount;

  // Sort: ready items first, then shortest remaining cooldown
  evaluated.sort((a, b) => {
    if (a.status.isReady !== b.status.isReady) return a.status.isReady ? -1 : 1;
    return a.status.remainingMs - b.status.remainingMs;
  });

  let listHtml = '';
  if (evaluated.length === 0) {
    listHtml = `
      <div class="empty-state">
        <span class="empty-icon">${ICONS.hourglass}</span>
        <h2 class="empty-title">目前沒有等待冷靜的墨水</h2>
        <p class="empty-desc">看到心動的新墨水時，先放進這裡比對已擁有的同色系庫存，並強制冷靜 ${COOLDOWN_DAYS} 天再決定。</p>
        <button type="button" class="btn btn-primary" data-action="add-wishlist">
          ${ICONS.plus}
          <span>加入想買的墨水</span>
        </button>
      </div>
    `;
  } else {
    listHtml = `<div class="card-list">${evaluated.map(renderWishCard).join('')}</div>`;
  }

  container.innerHTML = `
    <div class="summary-strip" aria-label="冷靜清單統計">
      <div class="summary-cell">
        <span class="summary-label">冷靜倒數中</span>
        <span class="summary-value">${coolingCount}<small>瓶</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">期滿可評估</span>
        <span class="summary-value">${readyCount}<small>瓶</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">已成功滅火</span>
        <span class="summary-value">${stats?.extinguishedCount || 0}<small>瓶</small></span>
      </div>
    </div>

    ${listHtml}
  `;

  bindWishlistEvents(container);
}

function renderWishCard({ item, status }) {
  const familyLabel = FAMILY_MAP[item.family]?.label || '未分類';
  const countdownText = status.isReady
    ? `${COOLDOWN_DAYS} 天冷靜期滿 · 可重新評估`
    : status.remainingDays <= 1 && status.remainingHours < 24
      ? `冷靜期剩餘 ${status.remainingHours} 小時`
      : `冷靜期剩餘 ${status.remainingDays} 天`;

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
              <span class="tag ${status.isReady ? 'tag-ready' : 'tag-cooldown'}">
                ${status.isReady ? '期滿可評估' : '冷靜中'}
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
            ${status.isReady ? `已於 ${status.unlockDateStr} 解鎖` : `解鎖日 ${status.unlockDateStr}`}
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
          成功滅火（放棄）
        </button>
        <span class="ink-actions-spacer"></span>
        ${
          status.isReady
            ? `
              <button type="button" class="btn btn-xs btn-ghost" data-action="extend" data-id="${escapeHtml(item.id)}">
                再冷靜 30 天
              </button>
              <button type="button" class="btn btn-xs btn-primary" data-action="promote" data-id="${escapeHtml(item.id)}">
                確認購入並入庫
              </button>
            `
            : `
              <button type="button" class="btn btn-xs btn-secondary" disabled title="需等 30 天冷靜期滿才能轉入墨水庫">
                ${ICONS.lock}
                <span>尚餘 ${status.remainingDays} 天解鎖</span>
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
        title: '確認成功滅火',
        message: `決定不買「${item.brand} ${item.name}」了嗎？這筆記錄將移出清單並計入你的成功滅火次數。`,
        confirmLabel: '確認放棄購買',
        danger: false,
        onConfirm: () => {
          extinguishWishlistItem(item.id);
          showToast(`成功滅火「${item.name}」，省下一筆墨水預算`);
        }
      });
    });
  });

  container.querySelectorAll('[data-action="extend"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      extendWishlistCooldown(btn.dataset.id);
      showToast('已重新開啟 30 天冷靜期');
    });
  });

  container.querySelectorAll('[data-action="promote"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getState().wishlist.find((w) => w.id === btn.dataset.id);
      if (item) openPromoteModal(item);
    });
  });
}
