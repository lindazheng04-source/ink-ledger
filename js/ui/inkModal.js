// Modals: Add/Edit Ink, Record Inking (Auto-Deduct), Add/Edit Pen, Add Wishlist, Promote, Confirm
import { COLOR_FAMILIES, COOLDOWN_DAYS, ICONS } from '../constants.js';
import {
  extractColorsFromFile,
  normalizeHex,
  sampleHexFromCanvas
} from '../colorExtractor.js';
import {
  addInk,
  addPen,
  addWishlistItem,
  formatMl,
  formatPenDisplayName,
  getState,
  promoteWishlistToInventory,
  recordInking,
  updateInk,
  updatePen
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

/* ---------- 1. Record Inking Modal (Choose Saved Pen or Enter New Pen + Auto-Deduct Ink ml) ---------- */

export function openInkingModal({ inkId = null, penId = null } = {}) {
  const { inks = [], pens = [] } = getState();
  if (inks.length === 0) {
    showToast('請先在墨水庫新增墨水');
    return;
  }

  const fixedInk = inkId ? inks.find((i) => i.id === inkId) : null;
  const fixedPen = penId ? pens.find((p) => p.id === penId) : null;
  let selectedInkId = fixedInk ? fixedInk.id : (fixedPen?.currentInkId || inks[0].id);

  // If penId is provided, lock to existing pen; otherwise default to existing if pens exist
  let penMode = fixedPen || pens.length > 0 ? 'existing' : 'new';
  let selectedPenId = fixedPen ? fixedPen.id : (pens[0]?.id || '');

  const getActiveInk = () => inks.find((i) => i.id === selectedInkId) || inks[0];
  const getActivePen = () => pens.find((p) => p.id === selectedPenId) || null;
  const initialFillMl = penMode === 'existing' && getActivePen() ? getActivePen().fillCapacityMl : 0.8;

  const inkSectionHtml = fixedInk
    ? `
      <div class="compare-pair">
        <div class="swatch-chip" style="width:44px;height:44px;background-color:${escapeHtml(fixedInk.hex)};"></div>
        <div class="compare-info">
          <div class="compare-ink-name">${escapeHtml(fixedInk.brand)} · ${escapeHtml(fixedInk.name)}</div>
          <div class="compare-ink-meta">
            ${escapeHtml(fixedInk.hex)} · 目前剩餘 ${formatMl(fixedInk.remainingMl)} / ${formatMl(fixedInk.capacityMl)} ml (${fixedInk.remainingPct}%)
          </div>
        </div>
      </div>
    `
    : `
      <div class="form-field">
        <label class="form-label" for="inking-ink-select">選擇要裝填的墨水</label>
        <div class="compare-pair" style="padding:8px 10px;">
          <div class="swatch-chip" id="inking-ink-swatch" style="width:36px;height:36px;background-color:${escapeHtml(getActiveInk().hex)};"></div>
          <select id="inking-ink-select" class="input-field" style="flex:1;">
            ${inks
              .map(
                (i) => `
              <option value="${escapeHtml(i.id)}" ${i.id === selectedInkId ? 'selected' : ''}>
                ${escapeHtml(i.brand)} · ${escapeHtml(i.name)}（剩 ${formatMl(i.remainingMl)} ml）
              </option>
            `
              )
              .join('')}
          </select>
        </div>
      </div>
    `;

  const penSelectorSectionHtml = fixedPen
    ? `
      <div class="form-field">
        <span class="form-label">上墨鋼筆</span>
        <div class="pen-loaded-box">
          <span class="pen-loaded-name">${escapeHtml(formatPenDisplayName(fixedPen))}</span>
          <span class="pen-loaded-meta">預設容量 ${formatMl(fixedPen.fillCapacityMl)} ml</span>
        </div>
      </div>
    `
    : `
      <div class="form-field">
        <span class="form-label">選擇或填寫上墨鋼筆</span>
        <div class="mode-switch" role="tablist">
          <button type="button" class="mode-btn ${penMode === 'existing' ? 'is-active' : ''}" data-pen-mode="existing" ${pens.length === 0 ? 'disabled' : ''}>
            選擇已存鋼筆（${pens.length}）
          </button>
          <button type="button" class="mode-btn ${penMode === 'new' ? 'is-active' : ''}" data-pen-mode="new">
            自行填寫新鋼筆
          </button>
        </div>
      </div>

      <div id="panel-existing-pen" ${penMode === 'existing' ? '' : 'hidden'}>
        <div class="form-field">
          <label class="form-label" for="inking-pen-select">已儲存的鋼筆</label>
          <select id="inking-pen-select" class="input-field">
            ${pens
              .map(
                (p) => `
              <option value="${escapeHtml(p.id)}" ${p.id === selectedPenId ? 'selected' : ''}>
                ${escapeHtml(formatPenDisplayName(p))} · ${formatMl(p.fillCapacityMl)} ml
              </option>
            `
              )
              .join('')}
          </select>
        </div>
      </div>

      <div id="panel-new-pen" class="sub-panel" ${penMode === 'new' ? '' : 'hidden'}>
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label" for="new-pen-brand">鋼筆品牌（選填）</label>
            <input type="text" id="new-pen-brand" class="input-field" placeholder="例如：Pilot / Lamy">
          </div>
          <div class="form-field">
            <label class="form-label" for="new-pen-name">鋼筆名稱 / 型號</label>
            <input type="text" id="new-pen-name" class="input-field" placeholder="例如：Custom 823">
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label" for="new-pen-nib">筆尖（選填）</label>
            <input type="text" id="new-pen-nib" class="input-field" placeholder="EF / F / MF / M / B">
          </div>
          <div class="form-field">
            <label class="form-label" for="new-pen-cap">預設上墨容量（ml）</label>
            <input type="number" id="new-pen-cap" class="input-field" min="0.05" max="20" step="0.05" value="0.8">
          </div>
        </div>
        <label class="checkbox-row" style="padding:8px 10px;">
          <input type="checkbox" id="new-pen-save" checked>
          <span>儲存至「鋼筆」頁面，之後上墨可直接選擇</span>
        </label>
      </div>
    `;

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">記錄上墨與扣墨</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>

    <form id="inking-form" class="modal-body">
      ${inkSectionHtml}
      ${penSelectorSectionHtml}

      <div class="form-field">
        <div class="form-label">
          <label for="inking-amount">本次上墨容量（ml）</label>
          <span class="form-hint">可依實際吸墨量微調</span>
        </div>
        <input type="number" id="inking-amount" class="input-field" min="0" max="20" step="0.05" required value="${formatMl(initialFillMl)}">
        <div class="preset-chips">
          <button type="button" class="preset-chip" data-preset-ml="0.5">0.5 ml 吸墨器</button>
          <button type="button" class="preset-chip" data-preset-ml="0.8">0.8 ml 標準</button>
          <button type="button" class="preset-chip" data-preset-ml="1.2">1.2 ml 大吸墨器</button>
          <button type="button" class="preset-chip" data-preset-ml="1.5">1.5 ml 活塞</button>
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="inking-deduct" checked>
        <span>自動從墨水剩餘容量扣除本次上墨量</span>
      </label>

      <div class="deduct-preview" id="deduct-preview"></div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
      <button type="submit" form="inking-form" class="btn btn-primary">
        ${ICONS.drop}
        <span>確認上墨</span>
      </button>
    </div>
  `);

  const { sheet } = getModalElements();
  const inkSelect = sheet.querySelector('#inking-ink-select');
  const inkSwatch = sheet.querySelector('#inking-ink-swatch');
  const penSelect = sheet.querySelector('#inking-pen-select');
  const panelExisting = sheet.querySelector('#panel-existing-pen');
  const panelNew = sheet.querySelector('#panel-new-pen');
  const newPenCapInput = sheet.querySelector('#new-pen-cap');
  const amountInput = sheet.querySelector('#inking-amount');
  const deductCheck = sheet.querySelector('#inking-deduct');
  const previewBox = sheet.querySelector('#deduct-preview');

  function updateDeductionPreview() {
    const ink = getActiveInk();
    const amount = Math.max(0, Number(amountInput.value) || 0);
    const willDeduct = deductCheck.checked;

    if (!willDeduct) {
      previewBox.classList.remove('is-warning');
      previewBox.innerHTML = `
        <div class="deduct-formula">不扣除容量 · 維持剩餘 ${formatMl(ink.remainingMl)} ml（${ink.remainingPct}%）</div>
        <div class="deduct-sub">僅記錄鋼筆目前上墨狀態與上墨紀錄。</div>
      `;
      return;
    }

    const nextMl = Math.max(0, Math.round((ink.remainingMl - amount) * 100) / 100);
    const nextPct = ink.capacityMl > 0 ? Math.max(0, Math.min(100, Math.round((nextMl / ink.capacityMl) * 100))) : 0;
    const isShort = amount > ink.remainingMl;

    previewBox.classList.toggle('is-warning', isShort);
    previewBox.innerHTML = `
      <div class="deduct-formula">
        扣墨試算：${formatMl(ink.remainingMl)} ml − ${formatMl(amount)} ml ＝ ${formatMl(nextMl)} ml（${nextPct}%）
      </div>
      <div class="deduct-sub">
        ${isShort ? '提醒：墨水剩餘量少於本次上墨容量，確認後剩餘量將歸零。' : `原瓶容量 ${formatMl(ink.capacityMl)} ml，確認後將自動更新墨水庫剩餘量。`}
      </div>
    `;
  }

  if (inkSelect) {
    inkSelect.addEventListener('change', () => {
      selectedInkId = inkSelect.value;
      const ink = getActiveInk();
      if (inkSwatch) inkSwatch.style.backgroundColor = ink.hex;
      updateDeductionPreview();
    });
  }

  sheet.querySelectorAll('[data-pen-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      penMode = btn.dataset.penMode;
      sheet.querySelectorAll('[data-pen-mode]').forEach((b) =>
        b.classList.toggle('is-active', b.dataset.penMode === penMode)
      );
      if (panelExisting) panelExisting.hidden = penMode !== 'existing';
      if (panelNew) panelNew.hidden = penMode !== 'new';

      if (penMode === 'existing') {
        const p = getActivePen();
        if (p) amountInput.value = formatMl(p.fillCapacityMl);
      } else if (newPenCapInput) {
        amountInput.value = newPenCapInput.value || '0.8';
      }
      updateDeductionPreview();
    });
  });

  if (penSelect) {
    penSelect.addEventListener('change', () => {
      selectedPenId = penSelect.value;
      const p = getActivePen();
      if (p) {
        amountInput.value = formatMl(p.fillCapacityMl);
        updateDeductionPreview();
      }
    });
  }

  if (newPenCapInput) {
    newPenCapInput.addEventListener('input', () => {
      if (penMode === 'new') {
        amountInput.value = newPenCapInput.value;
        updateDeductionPreview();
      }
    });
  }

  sheet.querySelectorAll('[data-preset-ml]').forEach((chip) => {
    chip.addEventListener('click', () => {
      amountInput.value = chip.dataset.presetMl;
      if (penMode === 'new' && newPenCapInput) {
        newPenCapInput.value = chip.dataset.presetMl;
      }
      updateDeductionPreview();
    });
  });

  amountInput.addEventListener('input', updateDeductionPreview);
  deductCheck.addEventListener('change', updateDeductionPreview);
  updateDeductionPreview();

  sheet.querySelector('#inking-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const amountMl = Math.max(0, Number(amountInput.value) || 0);
    const deductFromInk = deductCheck.checked;

    let res;
    if (penMode === 'existing') {
      res = recordInking({
        inkId: selectedInkId,
        penId: selectedPenId,
        amountMl,
        deductFromInk
      });
    } else {
      const brand = sheet.querySelector('#new-pen-brand')?.value || '';
      const name = sheet.querySelector('#new-pen-name')?.value || '';
      if (!brand.trim() && !name.trim()) {
        showToast('請填寫鋼筆名稱或品牌');
        sheet.querySelector('#new-pen-name')?.focus();
        return;
      }
      res = recordInking({
        inkId: selectedInkId,
        newPen: {
          brand,
          name,
          nib: sheet.querySelector('#new-pen-nib')?.value || '',
          fillCapacityMl: Number(newPenCapInput?.value) || amountMl || 0.8,
          saveToPens: sheet.querySelector('#new-pen-save')?.checked !== false
        },
        amountMl,
        deductFromInk
      });
    }

    if (!res.ok) {
      showToast(res.error);
      return;
    }

    const penText = formatPenDisplayName(res.pen);
    if (deductFromInk) {
      showToast(`已上墨至「${penText}」，自動扣除 ${formatMl(res.deductedMl)} ml（剩餘 ${formatMl(res.remainingMl)} ml）`);
    } else {
      showToast(`已記錄「${penText}」上墨`);
    }
    closeModal();
  });
}

/* ---------- 2. Add / Edit Pen Modal (Pens Page) ---------- */

export function openPenModal(existingPen = null) {
  const isEdit = Boolean(existingPen);
  const initial = existingPen || {
    brand: '',
    name: '',
    nib: '',
    fillCapacityMl: 0.8,
    note: ''
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${isEdit ? '編輯鋼筆資料' : '新增鋼筆'}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="關閉">${ICONS.close}</button>
    </div>

    <form id="pen-form" class="modal-body">
      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="pen-brand">品牌（選填）</label>
          <input type="text" id="pen-brand" class="input-field" placeholder="例如：Pilot / Sailor / Lamy" value="${escapeHtml(initial.brand)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="pen-name">型號 / 名稱</label>
          <input type="text" id="pen-name" class="input-field" required placeholder="例如：Custom 823 琥珀" value="${escapeHtml(initial.name)}">
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="pen-nib">筆尖粗細（選填）</label>
          <input type="text" id="pen-nib" class="input-field" placeholder="EF / F / MF / M / B" value="${escapeHtml(initial.nib)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="pen-cap">預設單次上墨容量（ml）</label>
          <input type="number" id="pen-cap" class="input-field" min="0.05" max="20" step="0.05" required value="${formatMl(initial.fillCapacityMl)}">
        </div>
      </div>

      <div class="preset-chips">
        <button type="button" class="preset-chip" data-pen-preset="0.5">0.5 ml 細吸墨器</button>
        <button type="button" class="preset-chip" data-pen-preset="0.8">0.8 ml 標準吸墨器</button>
        <button type="button" class="preset-chip" data-pen-preset="1.2">1.2 ml 大吸墨器</button>
        <button type="button" class="preset-chip" data-pen-preset="1.5">1.5 ml 活塞</button>
        <button type="button" class="preset-chip" data-pen-preset="2.0">2.0 ml 負壓</button>
      </div>

      <div class="form-field">
        <label class="form-label" for="pen-note">備註（選填）</label>
        <textarea id="pen-note" class="input-field" rows="2" placeholder="上墨方式、出墨量特性、慣用吸墨器型號…">${escapeHtml(initial.note)}</textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
      <button type="submit" form="pen-form" class="btn btn-primary">${isEdit ? '儲存變更' : '加入鋼筆清單'}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const capInput = sheet.querySelector('#pen-cap');

  sheet.querySelectorAll('[data-pen-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      capInput.value = chip.dataset.penPreset;
    });
  });

  sheet.querySelector('#pen-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = {
      brand: sheet.querySelector('#pen-brand').value,
      name: sheet.querySelector('#pen-name').value,
      nib: sheet.querySelector('#pen-nib').value,
      fillCapacityMl: Number(capInput.value) || 0.8,
      note: sheet.querySelector('#pen-note').value
    };
    if (!payload.name.trim() && !payload.brand.trim()) {
      showToast('請輸入鋼筆名稱');
      return;
    }

    if (isEdit) {
      updatePen(existingPen.id, payload);
      showToast(`已更新鋼筆「${payload.name}」`);
    } else {
      addPen(payload);
      showToast(`已新增鋼筆「${payload.name}」`);
    }
    closeModal();
  });
}

/* ---------- 3. Add / Edit Inventory Ink Modal ---------- */

export function openInkModal(existingInk = null) {
  const isEdit = Boolean(existingInk);
  const { pens = [] } = getState();
  const initial = existingInk || {
    brand: '',
    name: '',
    family: 'blue-black',
    hex: '#22495A',
    capacityMl: 50,
    remainingMl: 50,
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

      ${
        !isEdit
          ? `
        <div id="inline-pen-panel" class="sub-panel" ${initial.isInked ? '' : 'hidden'}>
          <div class="form-field">
            <label class="form-label" for="inline-pen-choice">指定上墨鋼筆（可選已存或新填）</label>
            <select id="inline-pen-choice" class="input-field">
              <option value="__none__">暫不指定特定鋼筆</option>
              ${pens
                .map(
                  (p) => `
                <option value="${escapeHtml(p.id)}">
                  ${escapeHtml(formatPenDisplayName(p))} · ${formatMl(p.fillCapacityMl)} ml
                </option>
              `
                )
                .join('')}
              <option value="__new__">+ 自行填寫新鋼筆…</option>
            </select>
          </div>

          <div id="inline-new-pen-fields" class="form-grid" hidden>
            <div class="form-row-2">
              <div class="form-field">
                <label class="form-label" for="inline-new-pen-name">鋼筆名稱</label>
                <input type="text" id="inline-new-pen-name" class="input-field" placeholder="例如：Lamy Safari">
              </div>
              <div class="form-field">
                <label class="form-label" for="inline-new-pen-cap">上墨容量（ml）</label>
                <input type="number" id="inline-new-pen-cap" class="input-field" min="0.05" max="20" step="0.05" value="0.8">
              </div>
            </div>
          </div>

          <label class="checkbox-row" id="inline-deduct-row" style="padding:8px 10px;" hidden>
            <input type="checkbox" id="inline-deduct-check" checked>
            <span id="inline-deduct-label">同時自動扣除這次上墨容量</span>
          </label>
        </div>
      `
          : ''
      }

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
  const inkedCheck = sheet.querySelector('#field-inked');
  const inlinePenPanel = sheet.querySelector('#inline-pen-panel');
  const inlinePenChoice = sheet.querySelector('#inline-pen-choice');
  const inlineNewPenFields = sheet.querySelector('#inline-new-pen-fields');
  const inlineNewPenCap = sheet.querySelector('#inline-new-pen-cap');
  const inlineDeductRow = sheet.querySelector('#inline-deduct-row');
  const inlineDeductLabel = sheet.querySelector('#inline-deduct-label');

  let remainingSliderTouched = false;

  function updateRemainingHint() {
    const cap = Number(capInput.value) || 0;
    const pct = Number(remInput.value) || 0;
    const ml = isEdit && !remainingSliderTouched && Number(capInput.value) === existingInk.capacityMl
      ? existingInk.remainingMl
      : Math.round(((cap * pct) / 100) * 100) / 100;
    remReadout.textContent = `${pct}%`;
    remMlHint.textContent = `約剩 ${formatMl(ml)} ml`;
  }
  capInput.addEventListener('input', () => {
    remainingSliderTouched = true;
    updateRemainingHint();
  });
  remInput.addEventListener('input', () => {
    remainingSliderTouched = true;
    updateRemainingHint();
  });
  updateRemainingHint();

  function refreshInlinePenUi() {
    if (!inlinePenPanel) return;
    inlinePenPanel.hidden = !inkedCheck.checked;
    if (!inkedCheck.checked) return;

    const val = inlinePenChoice.value;
    inlineNewPenFields.hidden = val !== '__new__';
    inlineDeductRow.hidden = val === '__none__';

    if (val === '__new__') {
      const ml = formatMl(Number(inlineNewPenCap.value) || 0.8);
      inlineDeductLabel.textContent = `同時自動扣除本次上墨容量（-${ml} ml）`;
    } else if (val !== '__none__') {
      const chosen = pens.find((p) => p.id === val);
      const ml = chosen ? formatMl(chosen.fillCapacityMl) : '0.8';
      inlineDeductLabel.textContent = `同時自動扣除本次上墨容量（-${ml} ml）`;
    }
  }

  if (inkedCheck && inlinePenPanel) {
    inkedCheck.addEventListener('change', refreshInlinePenUi);
    inlinePenChoice.addEventListener('change', refreshInlinePenUi);
    inlineNewPenCap.addEventListener('input', refreshInlinePenUi);
    refreshInlinePenUi();
  }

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
      isInked: inkedCheck.checked,
      note: sheet.querySelector('#field-note').value
    };

    if (!isEdit || remainingSliderTouched) {
      payload.remainingPct = Number(remInput.value);
    }

    if (isEdit) {
      updateInk(existingInk.id, payload);
      showToast(`已更新「${payload.name}」`);
      closeModal();
      return;
    }

    const created = addInk(payload);
    if (inkedCheck.checked && inlinePenChoice && inlinePenChoice.value !== '__none__') {
      const deduct = sheet.querySelector('#inline-deduct-check')?.checked !== false;
      if (inlinePenChoice.value === '__new__') {
        const penName = sheet.querySelector('#inline-new-pen-name')?.value?.trim();
        const cap = Number(inlineNewPenCap?.value) || 0.8;
        if (penName) {
          const r = recordInking({
            inkId: created.id,
            newPen: { name: penName, fillCapacityMl: cap, saveToPens: true },
            amountMl: cap,
            deductFromInk: deduct
          });
          if (r.ok && deduct) {
            showToast(`已入庫並上墨至「${penName}」，自動扣除 ${formatMl(r.deductedMl)} ml`);
            closeModal();
            return;
          }
        }
      } else {
        const r = recordInking({
          inkId: created.id,
          penId: inlinePenChoice.value,
          deductFromInk: deduct
        });
        if (r.ok && deduct) {
          showToast(`已入庫並上墨至「${formatPenDisplayName(r.pen)}」，自動扣除 ${formatMl(r.deductedMl)} ml`);
          closeModal();
          return;
        }
      }
    }

    showToast(`已將「${payload.name}」加入墨水庫`);
    closeModal();
  });
}

/* ---------- 4. Add Wishlist Modal (with Live Same-Family Comparison) ---------- */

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

/* ---------- 5. Promote Matured Wishlist Item to Inventory ---------- */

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

/* ---------- 6. Minimalist Confirm Dialog ---------- */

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
