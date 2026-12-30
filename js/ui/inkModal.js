// Modals: Add/Edit Ink, Add Wishlist (with Live Same-Family Comparison), Promote to Inventory, Confirm
import { COLOR_FAMILIES, COOLDOWN_DAYS, ICONS } from '../constants.js';
import {
  extractColorsFromFile,
  normalizeHex,
  sampleHexFromCanvas
} from '../colorExtractor.js';
import {
  addInk,
  addWishlistItem,
  promoteWishlistToInventory,
  updateInk
} from '../store.js';
import { renderSameFamilyCompareHtml } from './wishlistView.js';
import { escapeHtml, showToast } from './toast.js';

function getModalElements() {
  return {
    backdrop: document.getElementById('modal-backdrop'),
    sheet: document.getElementById('modal-sheet')
  };
}

let escHandler = null;

export function closeModal() {
  const { backdrop, sheet } = getModalElements();
  if (!backdrop || !sheet) return;
  backdrop.hidden = true;
  sheet.innerHTML = '';
  document.body.style.overflow = '';
  if (escHandler) {
    document.removeEventListener('keydown', escHandler);
    escHandler = null;
  }
}

function openModalShell(html) {
  const { backdrop, sheet } = getModalElements();
  if (!backdrop || !sheet) return;

  sheet.innerHTML = html;
  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';

  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeModal();
  };

  if (escHandler) document.removeEventListener('keydown', escHandler);
  escHandler = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', escHandler);

  sheet.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });
}

function renderColorExtractorSection(initialHex, noteText = '上傳色卡或書寫照片，自動吸取占比最高的墨水主色碼（自動略過白紙底色）。') {
  return `
    <div class="form-field">
      <div class="form-label">
        <span>墨水色碼（上傳圖片自動吸色）</span>
        <span class="form-hint">支援點圖微調</span>
      </div>
      <div class="extractor-box">
        <div class="extractor-top">
          <div class="extractor-preview-swatch" id="swatch-preview" style="background-color:${escapeHtml(initialHex)};"></div>
          <div class="extractor-controls">
            <label class="upload-label" for="ink-image-input">
              ${ICONS.image}
              <span>上傳色卡 / 試色圖吸取主色</span>
            </label>
            <input type="file" id="ink-image-input" class="upload-input-hidden" accept="image/*">
            <div class="hex-input-group">
              <input
                type="text"
                id="field-hex"
                name="hex"
                class="input-field hex-input"
                value="${escapeHtml(initialHex)}"
                maxlength="7"
                placeholder="#22495A"
                aria-label="Hex 色碼"
              >
              <span class="form-hint" id="extractor-status">${escapeHtml(noteText)}</span>
            </div>
          </div>
        </div>

        <div class="canvas-preview-wrap" id="canvas-preview-wrap" hidden>
          <span class="form-hint">主色已自動吸取；點擊下方候選色塊或直接點選圖片任意位置可微調色碼：</span>
          <canvas id="extractor-canvas" class="extractor-canvas"></canvas>
          <div class="palette-chips" id="palette-chips"></div>
        </div>
      </div>
    </div>
  `;
}

function bindColorExtractorHandlers(sheet, onColorChanged) {
  const fileInput = sheet.querySelector('#ink-image-input');
  const hexInput = sheet.querySelector('#field-hex');
  const swatchPreview = sheet.querySelector('#swatch-preview');
  const statusEl = sheet.querySelector('#extractor-status');
  const previewWrap = sheet.querySelector('#canvas-preview-wrap');
  const canvas = sheet.querySelector('#extractor-canvas');
  const chipsContainer = sheet.querySelector('#palette-chips');
  const familySelect = sheet.querySelector('#field-family');

  function applyColor(hex, suggestedFamily = null) {
    const norm = normalizeHex(hex);
    if (!norm) return;
    hexInput.value = norm;
    swatchPreview.style.backgroundColor = norm;
    if (suggestedFamily && familySelect) {
      familySelect.value = suggestedFamily;
    }
    if (chipsContainer) {
      chipsContainer.querySelectorAll('.palette-chip').forEach((chip) => {
        chip.classList.toggle('is-selected', chip.dataset.hex === norm);
      });
    }
    if (onColorChanged) onColorChanged(norm, familySelect ? familySelect.value : null);
  }

  hexInput.addEventListener('input', () => {
    const norm = normalizeHex(hexInput.value);
    if (norm) {
      swatchPreview.style.backgroundColor = norm;
      if (onColorChanged) onColorChanged(norm, familySelect ? familySelect.value : null);
    }
  });

  hexInput.addEventListener('blur', () => {
    const norm = normalizeHex(hexInput.value);
    if (norm) hexInput.value = norm;
  });

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    statusEl.textContent = '正在分析圖片主色…';
    try {
      const result = await extractColorsFromFile(file, canvas);
      previewWrap.hidden = false;
      statusEl.textContent = result.ignoredPaper
        ? `已自動略過紙張底色，吸取主色 ${result.dominantHex}（占比 ${result.palette[0].share}%）`
        : `已吸取占比最高色碼 ${result.dominantHex}（占比 ${result.palette[0].share}%）`;

      chipsContainer.innerHTML = result.palette
        .map(
          (item, idx) => `
          <button type="button" class="palette-chip ${idx === 0 ? 'is-selected' : ''}" data-hex="${item.hex}">
            <span class="palette-chip-color" style="background-color:${item.hex};"></span>
            <span>${item.hex} · ${item.share}%</span>
          </button>
        `
        )
        .join('');

      chipsContainer.querySelectorAll('.palette-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          applyColor(chip.dataset.hex);
          statusEl.textContent = `已切換為候選色碼 ${chip.dataset.hex}`;
        });
      });

      applyColor(result.dominantHex, result.suggestedFamily);
    } catch (err) {
      statusEl.textContent = err.message || '圖片吸色失敗，請更換圖片。';
      showToast(err.message || '圖片吸色失敗');
    }
    fileInput.value = '';
  });

  canvas.addEventListener('click', (e) => {
    const sampled = sampleHexFromCanvas(canvas, e.clientX, e.clientY);
    if (sampled) {
      applyColor(sampled.hex, sampled.suggestedFamily);
      statusEl.textContent = `已手動吸取點選位置色碼 ${sampled.hex}`;
    }
  });
}

function renderFamilyOptions(selectedId) {
  return COLOR_FAMILIES.map(
    (f) => `<option value="${f.id}" ${f.id === selectedId ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
  ).join('');
}

/* ---------- 1. Add / Edit Inventory Ink Modal ---------- */

export function openInkModal(existingInk = null) {
  const isEdit = Boolean(existingInk);
  const initial = existingInk || {
    brand: '',
    name: '',
    family: 'blue-black',
    hex: '#22495A',
    capacityMl: 50,
    remainingPct: 100,
    isInked: false,
    note: ''
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${isEdit ? '編輯墨水檔案' : '新增墨水入庫'}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>

    <form id="ink-form" class="modal-body">
      ${renderColorExtractorSection(initial.hex)}

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-brand">品牌</label>
          <input type="text" id="field-brand" name="brand" class="input-field" required placeholder="例如：Pilot 色彩雫" value="${escapeHtml(initial.brand)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="field-name">墨水名稱</label>
          <input type="text" id="field-name" name="name" class="input-field" required placeholder="例如：月夜 Tsuki-yo" value="${escapeHtml(initial.name)}">
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-family">色系分類</label>
          <select id="field-family" name="family" class="input-field">
            ${renderFamilyOptions(initial.family)}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="field-capacity">原瓶容量（ml）</label>
          <input type="number" id="field-capacity" name="capacityMl" class="input-field" min="1" max="1000" step="0.5" required value="${escapeHtml(initial.capacityMl)}">
        </div>
      </div>

      <div class="form-field">
        <div class="form-label">
          <label for="field-remaining">剩餘百分比</label>
          <span class="form-hint" id="remaining-ml-hint"></span>
        </div>
        <div class="range-row">
          <input type="range" id="field-remaining" name="remainingPct" class="range-slider" min="0" max="100" step="1" value="${escapeHtml(initial.remainingPct)}">
          <span class="range-readout" id="remaining-readout">${initial.remainingPct}%</span>
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="field-inked" name="isInked" ${initial.isInked ? 'checked' : ''}>
        <span style="display:inline-flex;width:14px;height:14px;">${ICONS.nib}</span>
        <span>目前正在鋼筆上墨中</span>
      </label>

      <div class="form-field">
        <label class="form-label" for="field-note">備註（選填）</label>
        <textarea id="field-note" name="note" class="input-field" rows="2" placeholder="紙張表現、Sheen、適配筆尖、購入日期等…">${escapeHtml(initial.note)}</textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
      <button type="submit" form="ink-form" class="btn btn-primary">${isEdit ? '儲存變更' : '加入墨水庫'}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  bindColorExtractorHandlers(sheet);

  const capInput = sheet.querySelector('#field-capacity');
  const remInput = sheet.querySelector('#field-remaining');
  const remReadout = sheet.querySelector('#remaining-readout');
  const remMlHint = sheet.querySelector('#remaining-ml-hint');

  function updateRemainingHint() {
    const cap = Number(capInput.value) || 0;
    const pct = Number(remInput.value) || 0;
    const ml = Math.round(((cap * pct) / 100) * 10) / 10;
    remReadout.textContent = `${pct}%`;
    remMlHint.textContent = `約剩 ${ml} ml`;
  }
  capInput.addEventListener('input', updateRemainingHint);
  remInput.addEventListener('input', updateRemainingHint);
  updateRemainingHint();

  const form = sheet.querySelector('#ink-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const hex = normalizeHex(sheet.querySelector('#field-hex').value);
    if (!hex) {
      showToast('請上傳圖片吸色或輸入有效的 6 碼 Hex 色碼（如 #22495A）');
      return;
    }

    const payload = {
      brand: sheet.querySelector('#field-brand').value,
      name: sheet.querySelector('#field-name').value,
      family: sheet.querySelector('#field-family').value,
      hex,
      capacityMl: Number(capInput.value),
      remainingPct: Number(remInput.value),
      isInked: sheet.querySelector('#field-inked').checked,
      note: sheet.querySelector('#field-note').value
    };

    if (isEdit) {
      updateInk(existingInk.id, payload);
      showToast(`已更新「${payload.name}」`);
    } else {
      addInk(payload);
      showToast(`已將「${payload.name}」加入墨水庫`);
    }
    closeModal();
  });
}

/* ---------- 2. Add Wishlist Modal (with Live Same-Family Comparison) ---------- */

export function openWishlistModal() {
  const defaultFamily = 'blue-black';
  const defaultHex = '#284C5E';

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">加入冷靜期願望單</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>

    <form id="wishlist-form" class="modal-body">
      ${renderColorExtractorSection(defaultHex, '上傳想買的墨水試色圖，立即與已擁有的同色系墨水比對。')}

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-brand">品牌</label>
          <input type="text" id="field-brand" name="brand" class="input-field" required placeholder="例如：Sailor 寫樂">
        </div>
        <div class="form-field">
          <label class="form-label" for="field-name">想買的墨水名稱</label>
          <input type="text" id="field-name" name="name" class="input-field" required placeholder="例如：蒼墨 Souboku">
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="field-family">色系分類（自動跳出同色系對比）</label>
        <select id="field-family" name="family" class="input-field">
          ${renderFamilyOptions(defaultFamily)}
        </select>
      </div>

      <!-- Live Same-Family Comparison Mount -->
      <div id="live-compare-mount">
        ${renderSameFamilyCompareHtml(defaultFamily, defaultHex)}
      </div>

      <div class="form-field">
        <label class="form-label" for="field-note">想買的原因 / 理性筆記（選填）</label>
        <textarea id="field-note" name="note" class="input-field" rows="2" placeholder="為什麼被燒到？目前手邊真的沒有可替代色嗎？"></textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>先不買了</button>
      <button type="submit" form="wishlist-form" class="btn btn-primary">
        ${ICONS.hourglass}
        <span>開啟 ${COOLDOWN_DAYS} 天冷靜倒數</span>
      </button>
    </div>
  `);

  const { sheet } = getModalElements();
  const familySelect = sheet.querySelector('#field-family');
  const hexInput = sheet.querySelector('#field-hex');
  const compareMount = sheet.querySelector('#live-compare-mount');

  function refreshLiveCompare() {
    const hex = normalizeHex(hexInput.value) || defaultHex;
    compareMount.innerHTML = renderSameFamilyCompareHtml(familySelect.value, hex);
  }

  bindColorExtractorHandlers(sheet, () => {
    refreshLiveCompare();
  });

  familySelect.addEventListener('change', refreshLiveCompare);

  const form = sheet.querySelector('#wishlist-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const hex = normalizeHex(hexInput.value);
    if (!hex) {
      showToast('請上傳試色圖吸色或輸入有效的 Hex 色碼');
      return;
    }
    const item = addWishlistItem({
      brand: sheet.querySelector('#field-brand').value,
      name: sheet.querySelector('#field-name').value,
      family: familySelect.value,
      hex,
      note: sheet.querySelector('#field-note').value
    });
    showToast(`已將「${item.name}」放入清單，開始 ${COOLDOWN_DAYS} 天冷靜期`);
    closeModal();
  });
}

/* ---------- 3. Promote Matured Wishlist Item to Inventory ---------- */

export function openPromoteModal(wishlistItem) {
  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">冷靜期滿 · 確認入庫</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>

    <form id="promote-form" class="modal-body">
      <div class="compare-pair">
        <div class="swatch-chip" style="width:44px;height:44px;background-color:${escapeHtml(wishlistItem.hex)};"></div>
        <div class="compare-info">
          <div class="compare-ink-name">${escapeHtml(wishlistItem.brand)} · ${escapeHtml(wishlistItem.name)}</div>
          <div class="compare-ink-meta">${escapeHtml(wishlistItem.hex)} · 已通過 30 天冷靜考驗</div>
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="promote-capacity">購入容量（ml）</label>
        <input type="number" id="promote-capacity" class="input-field" min="1" max="1000" step="0.5" value="30" required>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="promote-inked">
        <span style="display:inline-flex;width:14px;height:14px;">${ICONS.nib}</span>
        <span>立刻標記為上墨中</span>
      </label>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
      <button type="submit" form="promote-form" class="btn btn-primary">確認轉入墨水庫</button>
    </div>
  `);

  const { sheet } = getModalElements();
  sheet.querySelector('#promote-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const res = promoteWishlistToInventory(wishlistItem.id, {
      capacityMl: Number(sheet.querySelector('#promote-capacity').value),
      isInked: sheet.querySelector('#promote-inked').checked
    });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    showToast(`已將「${res.ink.name}」移入墨水庫`);
    closeModal();
  });
}

/* ---------- 4. Minimalist Confirm Dialog ---------- */

export function openConfirmModal({ title, message, confirmLabel = '確認', danger = false, onConfirm }) {
  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(title)}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>
    <div class="modal-body">
      <p class="panel-desc" style="color:var(--ink-primary);">${escapeHtml(message)}</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHtml(confirmLabel)}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  sheet.querySelector('#confirm-ok-btn').addEventListener('click', () => {
    closeModal();
    if (onConfirm) onConfirm();
  });
}
