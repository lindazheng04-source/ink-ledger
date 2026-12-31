// Modals: Inking (Auto-Deduct), Pen, Paper, Tag Managers, Custom Achievement, Ink, Hold List, Promote, Confirm
import { ACHIEVEMENT_METRICS, COOLDOWN_DAYS, DEFAULT_INK_TRAITS, ICONS } from '../constants.js';
import {
  extractColorsFromFile,
  normalizeHex,
  sampleHexFromCanvas
} from '../colorExtractor.js';
import {
  getFamilyLabel,
  getInkTraitLabel,
  getPaperLayoutLabel,
  getPaperSizeLabel,
  getPaperTypeLabel,
  t
} from '../i18n.js';
import {
  addCustomAchievement,
  addInk,
  addInkColor,
  addInkTrait,
  addPaper,
  addPaperTag,
  addPen,
  addWishlistItem,
  deleteInkColor,
  deleteInkTrait,
  deletePaperTag,
  formatMl,
  formatPenDisplayName,
  getItemConsumptionHistory,
  getPaperTagFallback,
  getState,
  promoteWishlistToInventory,
  recordInking,
  renameInkColor,
  renameInkTrait,
  renamePaperTag,
  restoreDefaultInkTraits,
  updateCustomAchievement,
  updateInk,
  updatePaper,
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

function renderColorExtractorSection(initialHex, noteText = t('extractor.defaultNote')) {
  return `
    <div class="form-field">
      <div class="form-label">
        <span>${escapeHtml(t('extractor.label'))}</span>
        <span class="form-hint">${escapeHtml(t('extractor.hintTap'))}</span>
      </div>
      <div class="extractor-box">
        <div class="extractor-top">
          <div class="extractor-preview-swatch" id="swatch-preview" style="background-color:${escapeHtml(initialHex)};"></div>
          <div class="extractor-controls">
            <label class="upload-label" for="ink-image-input">
              ${ICONS.image}
              <span>${escapeHtml(t('extractor.uploadBtn'))}</span>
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
                aria-label="Hex"
              >
              <span class="form-hint" id="extractor-status">${escapeHtml(noteText)}</span>
            </div>
          </div>
        </div>

        <div class="canvas-preview-wrap" id="canvas-preview-wrap" hidden>
          <span class="form-hint">${escapeHtml(t('extractor.canvasHint'))}</span>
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
      const hasOption = Array.from(familySelect.options).some((o) => o.value === suggestedFamily);
      if (hasOption) {
        familySelect.value = suggestedFamily;
      }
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
    statusEl.textContent = t('extractor.analyzing');
    try {
      const result = await extractColorsFromFile(file, canvas);
      previewWrap.hidden = false;
      statusEl.textContent = result.ignoredPaper
        ? t('extractor.ignoredPaper', { hex: result.dominantHex, share: result.palette[0].share })
        : t('extractor.pickedTop', { hex: result.dominantHex, share: result.palette[0].share });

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
          statusEl.textContent = t('extractor.switchedChip', { hex: chip.dataset.hex });
        });
      });

      applyColor(result.dominantHex, result.suggestedFamily);
    } catch (err) {
      statusEl.textContent = err.message || t('extractor.failed');
      showToast(err.message || t('extractor.failed'));
    }
    fileInput.value = '';
  });

  canvas.addEventListener('click', (e) => {
    const sampled = sampleHexFromCanvas(canvas, e.clientX, e.clientY);
    if (sampled) {
      applyColor(sampled.hex, sampled.suggestedFamily);
      statusEl.textContent = t('extractor.sampledSpot', { hex: sampled.hex });
    }
  });
}

function renderFamilyOptions(selectedId) {
  const { inkColors = [] } = getState();
  return inkColors.map(
    (f) => `<option value="${escapeHtml(f.id)}" ${f.id === selectedId ? 'selected' : ''}>${escapeHtml(getFamilyLabel(f.id, inkColors))}</option>`
  ).join('');
}

function renderTraitPickerSection(selectedTraits = []) {
  const { inkTraits = [] } = getState();
  if (inkTraits.length === 0) return '';
  const selectedSet = new Set(Array.isArray(selectedTraits) ? selectedTraits : []);
  return `
    <div class="form-field">
      <span class="form-label">${escapeHtml(t('modal.traitsLabel'))}</span>
      <div class="trait-picker" role="group" aria-label="${escapeHtml(t('modal.traitsLabel'))}">
        ${inkTraits.map((tr) => `
          <label class="trait-toggle">
            <input type="checkbox" name="inkTraits" value="${escapeHtml(tr.id)}" ${selectedSet.has(tr.id) ? 'checked' : ''}>
            <span>${escapeHtml(getInkTraitLabel(tr.id, inkTraits))}</span>
          </label>
        `).join('')}
      </div>
    </div>
  `;
}

function readSelectedTraits(sheet) {
  return Array.from(sheet.querySelectorAll('input[name="inkTraits"]:checked')).map((el) => el.value);
}

/* ---------- 1. Record Inking Modal ---------- */

export function openInkingModal({ inkId = null, penId = null } = {}) {
  const { inks = [], pens = [] } = getState();
  if (inks.length === 0) {
    showToast(t('pens.toastNoInks'));
    return;
  }

  const fixedInk = inkId ? inks.find((i) => i.id === inkId) : null;
  const fixedPen = penId ? pens.find((p) => p.id === penId) : null;
  let selectedInkId = fixedInk ? fixedInk.id : (fixedPen?.currentInkId || inks[0].id);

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
            ${escapeHtml(t('modal.inkingInkMeta', { hex: fixedInk.hex, rem: formatMl(fixedInk.remainingMl), cap: formatMl(fixedInk.capacityMl), pct: fixedInk.remainingPct }))}
          </div>
        </div>
      </div>
    `
    : `
      <div class="form-field">
        <label class="form-label" for="inking-ink-select">${escapeHtml(t('modal.inkingSelectInk'))}</label>
        <div class="compare-pair" style="padding:8px 10px;">
          <div class="swatch-chip" id="inking-ink-swatch" style="width:36px;height:36px;background-color:${escapeHtml(getActiveInk().hex)};"></div>
          <select id="inking-ink-select" class="input-field" style="flex:1;">
            ${inks
              .map(
                (i) => `
              <option value="${escapeHtml(i.id)}" ${i.id === selectedInkId ? 'selected' : ''}>
                ${escapeHtml(t('modal.inkingInkOption', { brand: i.brand, name: i.name, rem: formatMl(i.remainingMl) }))}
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
        <span class="form-label">${escapeHtml(t('modal.inkingPenLabel'))}</span>
        <div class="pen-loaded-box">
          <span class="pen-loaded-name">${escapeHtml(formatPenDisplayName(fixedPen))}</span>
          <span class="pen-loaded-meta">${escapeHtml(t('modal.inkingDefaultCap', { ml: formatMl(fixedPen.fillCapacityMl) }))}</span>
        </div>
      </div>
    `
    : `
      <div class="form-field">
        <span class="form-label">${escapeHtml(t('modal.inkingChooseOrEnter'))}</span>
        <div class="mode-switch" role="tablist">
          <button type="button" class="mode-btn ${penMode === 'existing' ? 'is-active' : ''}" data-pen-mode="existing" ${pens.length === 0 ? 'disabled' : ''}>
            ${escapeHtml(t('modal.inkingModeSaved', { n: pens.length }))}
          </button>
          <button type="button" class="mode-btn ${penMode === 'new' ? 'is-active' : ''}" data-pen-mode="new">
            ${escapeHtml(t('modal.inkingModeNew'))}
          </button>
        </div>
      </div>

      <div id="panel-existing-pen" ${penMode === 'existing' ? '' : 'hidden'}>
        <div class="form-field">
          <label class="form-label" for="inking-pen-select">${escapeHtml(t('modal.inkingSavedPens'))}</label>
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
            <label class="form-label" for="new-pen-brand">${escapeHtml(t('modal.penBrandOpt'))}</label>
            <input type="text" id="new-pen-brand" class="input-field" placeholder="${escapeHtml(t('modal.penBrandPh'))}">
          </div>
          <div class="form-field">
            <label class="form-label" for="new-pen-name">${escapeHtml(t('modal.penName'))}</label>
            <input type="text" id="new-pen-name" class="input-field" placeholder="${escapeHtml(t('modal.penNamePh'))}">
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label" for="new-pen-nib">${escapeHtml(t('modal.penNibOpt'))}</label>
            <input type="text" id="new-pen-nib" class="input-field" placeholder="${escapeHtml(t('modal.penNibPh'))}">
          </div>
          <div class="form-field">
            <label class="form-label" for="new-pen-cap">${escapeHtml(t('modal.penDefaultCap'))}</label>
            <input type="number" id="new-pen-cap" class="input-field" min="0.05" max="20" step="0.05" value="0.8">
          </div>
        </div>
        <label class="checkbox-row" style="padding:8px 10px;">
          <input type="checkbox" id="new-pen-save" checked>
          <span>${escapeHtml(t('modal.saveNewPen'))}</span>
        </label>
      </div>
    `;

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('modal.inkingTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="inking-form" class="modal-body">
      ${inkSectionHtml}
      ${penSelectorSectionHtml}

      <div class="form-field">
        <div class="form-label">
          <label for="inking-amount">${escapeHtml(t('modal.fillAmountLabel'))}</label>
          <span class="form-hint">${escapeHtml(t('modal.fillAmountHint'))}</span>
        </div>
        <input type="number" id="inking-amount" class="input-field" min="0" max="20" step="0.05" required value="${formatMl(initialFillMl)}">
        <div class="preset-chips">
          <button type="button" class="preset-chip" data-preset-ml="0.5">${escapeHtml(t('modal.presetConverter'))}</button>
          <button type="button" class="preset-chip" data-preset-ml="0.8">${escapeHtml(t('modal.presetStd'))}</button>
          <button type="button" class="preset-chip" data-preset-ml="1.2">${escapeHtml(t('modal.presetLarge'))}</button>
          <button type="button" class="preset-chip" data-preset-ml="1.5">${escapeHtml(t('modal.presetPiston'))}</button>
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="inking-deduct" checked>
        <span>${escapeHtml(t('modal.deductCheck'))}</span>
      </label>

      <div class="deduct-preview" id="deduct-preview"></div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="inking-form" class="btn btn-primary">
        ${ICONS.drop}
        <span>${escapeHtml(t('modal.btnConfirmInking'))}</span>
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
        <div class="deduct-formula">${escapeHtml(t('modal.deductNoFormula', { rem: formatMl(ink.remainingMl), pct: ink.remainingPct }))}</div>
        <div class="deduct-sub">${escapeHtml(t('modal.deductNoSub'))}</div>
      `;
      return;
    }

    const nextMl = Math.max(0, Math.round((ink.remainingMl - amount) * 100) / 100);
    const nextPct = ink.capacityMl > 0 ? Math.max(0, Math.min(100, Math.round((nextMl / ink.capacityMl) * 100))) : 0;
    const isShort = amount > ink.remainingMl;

    previewBox.classList.toggle('is-warning', isShort);
    previewBox.innerHTML = `
      <div class="deduct-formula">
        ${escapeHtml(t('modal.deductFormula', { rem: formatMl(ink.remainingMl), amt: formatMl(amount), next: formatMl(nextMl), pct: nextPct }))}
      </div>
      <div class="deduct-sub">
        ${escapeHtml(isShort ? t('modal.deductShortSub') : t('modal.deductNormalSub', { cap: formatMl(ink.capacityMl) }))}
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
        showToast(t('modal.toastNeedPenName'));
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
      showToast(t('modal.toastInkedDeducted', { pen: penText, deduct: formatMl(res.deductedMl), rem: formatMl(res.remainingMl) }));
    } else {
      showToast(t('modal.toastInkedOnly', { pen: penText }));
    }
    closeModal();
  });
}

/* ---------- 2. Add / Edit Pen Modal ---------- */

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
      <h2 class="modal-title" id="modal-title">${escapeHtml(isEdit ? t('modal.penEditTitle') : t('modal.penAddTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="pen-form" class="modal-body">
      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="pen-brand">${escapeHtml(t('modal.penBrandOpt'))}</label>
          <input type="text" id="pen-brand" class="input-field" placeholder="${escapeHtml(t('modal.penBrandPh'))}" value="${escapeHtml(initial.brand)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="pen-name">${escapeHtml(t('modal.penName'))}</label>
          <input type="text" id="pen-name" class="input-field" required placeholder="${escapeHtml(t('modal.penNamePh'))}" value="${escapeHtml(initial.name)}">
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="pen-nib">${escapeHtml(t('modal.penNibOpt'))}</label>
          <input type="text" id="pen-nib" class="input-field" placeholder="${escapeHtml(t('modal.penNibPh'))}" value="${escapeHtml(initial.nib)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="pen-cap">${escapeHtml(t('modal.penDefaultCap'))}</label>
          <input type="number" id="pen-cap" class="input-field" min="0.05" max="20" step="0.05" required value="${formatMl(initial.fillCapacityMl)}">
        </div>
      </div>

      <div class="preset-chips">
        <button type="button" class="preset-chip" data-pen-preset="0.5">${escapeHtml(t('modal.presetConverter'))}</button>
        <button type="button" class="preset-chip" data-pen-preset="0.8">${escapeHtml(t('modal.presetStd'))}</button>
        <button type="button" class="preset-chip" data-pen-preset="1.2">${escapeHtml(t('modal.presetLarge'))}</button>
        <button type="button" class="preset-chip" data-pen-preset="1.5">${escapeHtml(t('modal.presetPiston'))}</button>
        <button type="button" class="preset-chip" data-pen-preset="2.0">${escapeHtml(t('modal.presetVac'))}</button>
      </div>

      <div class="form-field">
        <label class="form-label" for="pen-note">${escapeHtml(t('modal.noteOptional'))}</label>
        <textarea id="pen-note" class="input-field" rows="2" placeholder="${escapeHtml(t('modal.penNotePh'))}">${escapeHtml(initial.note)}</textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="pen-form" class="btn btn-primary">${escapeHtml(isEdit ? t('common.save') : t('modal.btnAddPen'))}</button>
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
      showToast(t('modal.toastNeedPenName'));
      return;
    }

    if (isEdit) {
      updatePen(existingPen.id, payload);
      showToast(t('modal.toastPenUpdated', { name: payload.name }));
    } else {
      addPen(payload);
      showToast(t('modal.toastPenAdded', { name: payload.name }));
    }
    closeModal();
  });
}

/* ---------- 3. Add / Edit Paper Pad Modal (Dynamic Custom Size, Layout, Material) ---------- */

export function openPaperModal(existingPaper = null) {
  const isEdit = Boolean(existingPaper);
  const { paperSizes = [], paperLayouts = [], paperMaterials = [] } = getState();
  const defaultSize = paperSizes.some((s) => s.id === 'A5') ? 'A5' : (paperSizes[0]?.id || 'custom');
  const defaultLayout = paperLayouts.some((l) => l.id === 'lined') ? 'lined' : (paperLayouts[0]?.id || 'blank');
  const defaultMaterial = paperMaterials.some((m) => m.id === 'daily') ? 'daily' : (paperMaterials[0]?.id || 'daily');

  const initial = existingPaper || {
    name: '',
    size: defaultSize,
    customSize: '',
    layout: defaultLayout,
    paperType: defaultMaterial,
    totalSheets: 50,
    remainingSheets: 50
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(isEdit ? t('modal.paperEditTitle') : t('modal.paperAddTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="paper-form" class="modal-body">
      <div class="form-field">
        <label class="form-label" for="paper-name">${escapeHtml(t('modal.paperName'))}</label>
        <input type="text" id="paper-name" class="input-field" required placeholder="${escapeHtml(t('modal.paperNamePh'))}" value="${escapeHtml(initial.name)}">
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="paper-size">${escapeHtml(t('modal.paperSize'))}</label>
          <select id="paper-size" class="input-field">
            ${paperSizes.map(
              (sz) => `<option value="${escapeHtml(sz.id)}" ${sz.id === initial.size ? 'selected' : ''}>${escapeHtml(getPaperSizeLabel(sz.id, '', false, paperSizes))}</option>`
            ).join('')}
          </select>
        </div>

        <div class="form-field">
          <label class="form-label" for="paper-layout">${escapeHtml(t('modal.paperLayout'))}</label>
          <select id="paper-layout" class="input-field">
            ${paperLayouts.map(
              (l) => `<option value="${escapeHtml(l.id)}" ${l.id === initial.layout ? 'selected' : ''}>${escapeHtml(getPaperLayoutLabel(l.id, paperLayouts))}</option>`
            ).join('')}
          </select>
        </div>
      </div>

      <div class="form-field" id="paper-custom-size-wrap" ${initial.size === 'custom' ? '' : 'hidden'}>
        <label class="form-label" for="paper-custom-size">${escapeHtml(t('modal.paperCustomSize'))}</label>
        <input type="text" id="paper-custom-size" class="input-field" maxlength="40" placeholder="${escapeHtml(t('modal.paperCustomSizePh'))}" value="${escapeHtml(initial.customSize || '')}">
      </div>

      <div class="form-field">
        <label class="form-label" for="paper-type">${escapeHtml(t('modal.paperType'))}</label>
        <select id="paper-type" class="input-field">
          ${paperMaterials.map(
            (pt) => `<option value="${escapeHtml(pt.id)}" ${pt.id === initial.paperType ? 'selected' : ''}>${escapeHtml(getPaperTypeLabel(pt.id, paperMaterials))}</option>`
          ).join('')}
        </select>
        <span class="form-hint">${escapeHtml(t('modal.paperTypeHint'))}</span>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="paper-total">${escapeHtml(t('modal.paperTotal'))}</label>
          <input type="number" id="paper-total" class="input-field" min="1" max="10000" step="1" required value="${initial.totalSheets}">
        </div>
        <div class="form-field">
          <label class="form-label" for="paper-remaining">${escapeHtml(t('modal.paperRemaining'))}</label>
          <input type="number" id="paper-remaining" class="input-field" min="0" max="10000" step="1" required value="${initial.remainingSheets}">
        </div>
      </div>

      <div class="preset-chips">
        <button type="button" class="preset-chip" data-paper-preset="30">30</button>
        <button type="button" class="preset-chip" data-paper-preset="50">50</button>
        <button type="button" class="preset-chip" data-paper-preset="80">80</button>
        <button type="button" class="preset-chip" data-paper-preset="100">100</button>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="paper-form" class="btn btn-primary">${escapeHtml(isEdit ? t('common.save') : t('modal.btnAddPaper'))}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const sizeSelect = sheet.querySelector('#paper-size');
  const customWrap = sheet.querySelector('#paper-custom-size-wrap');
  const customInput = sheet.querySelector('#paper-custom-size');
  const totalInput = sheet.querySelector('#paper-total');
  const remInput = sheet.querySelector('#paper-remaining');
  let remManuallyEdited = isEdit;

  sizeSelect.addEventListener('change', () => {
    customWrap.hidden = sizeSelect.value !== 'custom';
  });

  totalInput.addEventListener('input', () => {
    if (!remManuallyEdited) {
      remInput.value = totalInput.value;
    }
  });

  remInput.addEventListener('input', () => {
    remManuallyEdited = true;
  });

  sheet.querySelectorAll('[data-paper-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      totalInput.value = chip.dataset.paperPreset;
      if (!remManuallyEdited) {
        remInput.value = chip.dataset.paperPreset;
      }
    });
  });

  sheet.querySelector('#paper-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = sheet.querySelector('#paper-name').value.trim();
    if (!name) {
      showToast(t('modal.toastNeedPaperName'));
      return;
    }
    const totalSheets = Math.max(1, Math.round(Number(totalInput.value) || 50));
    const remainingSheets = Math.max(0, Math.min(totalSheets, Math.round(Number(remInput.value) || 0)));

    const payload = {
      name,
      size: sizeSelect.value,
      customSize: sizeSelect.value === 'custom' ? customInput.value.trim() : '',
      layout: sheet.querySelector('#paper-layout').value,
      paperType: sheet.querySelector('#paper-type').value,
      totalSheets,
      remainingSheets
    };

    if (isEdit) {
      updatePaper(existingPaper.id, payload);
      showToast(t('papers.toastUpdated', { name }));
    } else {
      addPaper(payload);
      showToast(t('papers.toastAdded', { name }));
    }
    closeModal();
  });
}

/* ---------- 3B. Paper Categories Manager Modal (Layouts / Materials / Sizes) ---------- */

export function openPaperCategoriesModal(initialDimension = 'layout') {
  let activeDim = ['layout', 'material', 'size'].includes(initialDimension) ? initialDimension : 'layout';
  let confirmDeleteId = null;

  const DIM_META = {
    layout: {
      stateKey: 'paperLayouts',
      paperField: 'layout',
      tabKey: 'paperMgr.tabLayout',
      phKey: 'paperMgr.phLayout',
      protectedId: null,
      getLabel: (id, list) => getPaperLayoutLabel(id, list)
    },
    material: {
      stateKey: 'paperMaterials',
      paperField: 'paperType',
      tabKey: 'paperMgr.tabMaterial',
      phKey: 'paperMgr.phMaterial',
      protectedId: null,
      getLabel: (id, list) => getPaperTypeLabel(id, list)
    },
    size: {
      stateKey: 'paperSizes',
      paperField: 'size',
      tabKey: 'paperMgr.tabSize',
      phKey: 'paperMgr.phSize',
      protectedId: 'custom',
      getLabel: (id, list) => getPaperSizeLabel(id, '', true, list)
    }
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('paperMgr.title'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <div class="modal-body" id="paper-mgr-body">
      <div class="tag-mgr-tabs" role="tablist">
        <button type="button" class="mode-btn" data-pmgr-dim="layout">${escapeHtml(t('paperMgr.tabLayout'))}</button>
        <button type="button" class="mode-btn" data-pmgr-dim="material">${escapeHtml(t('paperMgr.tabMaterial'))}</button>
        <button type="button" class="mode-btn" data-pmgr-dim="size">${escapeHtml(t('paperMgr.tabSize'))}</button>
      </div>

      <form class="tag-mgr-add" id="paper-mgr-add-form" autocomplete="off">
        <input type="text" id="paper-mgr-new-input" class="input-field" maxlength="30" placeholder="">
        <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t('paperMgr.btnAdd'))}</button>
      </form>

      <p class="form-hint" style="margin:0;">${escapeHtml(t('paperMgr.note'))}</p>

      <div class="tag-mgr-list" id="paper-mgr-list"></div>
    </div>

    <div class="modal-footer">
      <button type="button" class="btn btn-primary btn-sm" data-close-modal>${escapeHtml(t('common.close'))}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const addForm = sheet.querySelector('#paper-mgr-add-form');
  const newInput = sheet.querySelector('#paper-mgr-new-input');
  const listEl = sheet.querySelector('#paper-mgr-list');

  function renderManager() {
    const meta = DIM_META[activeDim];
    const st = getState();
    const tags = st[meta.stateKey] || [];
    const papers = st.papers || [];

    sheet.querySelectorAll('[data-pmgr-dim]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.pmgrDim === activeDim);
    });
    newInput.placeholder = t(meta.phKey);

    listEl.innerHTML = '';
    tags.forEach((tag) => {
      const label = meta.getLabel(tag.id, tags);
      const count = papers.filter((p) => p[meta.paperField] === tag.id).length;
      const isProtected = (meta.protectedId && tag.id === meta.protectedId) || tags.length <= 1;

      const row = document.createElement('div');
      row.className = 'tag-mgr-row';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'tag-mgr-input';
      input.maxLength = 30;
      input.value = label;
      input.setAttribute('aria-label', label);

      const countEl = document.createElement('span');
      countEl.className = 'tag-mgr-count';
      countEl.textContent = t('paperMgr.itemCount', { n: count });

      const commitRename = () => {
        const res = renamePaperTag(activeDim, tag.id, input.value);
        if (!res.ok) {
          showToast(res.error);
          input.value = label;
        } else if (!res.unchanged) {
          showToast(t('paperMgr.toastRenamed', { name: res.tag.name }));
          renderManager();
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitRename();
        }
      });

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn btn-secondary btn-xs';
      renameBtn.textContent = t('paperMgr.btnRename');
      renameBtn.addEventListener('click', commitRename);

      row.append(input, countEl, renameBtn);

      if (isProtected) {
        const prot = document.createElement('span');
        prot.className = 'tag-mgr-protected';
        prot.textContent = t('paperMgr.protected');
        row.appendChild(prot);
      } else {
        const isConfirming = confirmDeleteId === tag.id;
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = `btn btn-xs ${isConfirming ? 'btn-danger' : 'btn-ghost'}`;
        if (isConfirming && count > 0) {
          const fb = getPaperTagFallback(activeDim, tag.id);
          const fbLabel = fb ? meta.getLabel(fb.id, tags.filter((x) => x.id !== tag.id)) : '';
          delBtn.textContent = t('paperMgr.confirmDeleteFallback', { n: count, target: fbLabel });
        } else {
          delBtn.textContent = t('paperMgr.btnDelete');
        }
        delBtn.addEventListener('click', () => {
          if (count > 0 && confirmDeleteId !== tag.id) {
            confirmDeleteId = tag.id;
            renderManager();
            return;
          }
          confirmDeleteId = null;
          const res = deletePaperTag(activeDim, tag.id);
          if (!res.ok) {
            showToast(res.error);
            return;
          }
          if (res.movedCount > 0) {
            showToast(t('paperMgr.toastDeletedMoved', {
              name: res.deletedLabel,
              n: res.movedCount,
              target: res.fallbackLabel
            }));
          } else {
            showToast(t('paperMgr.toastDeleted', { name: res.deletedLabel }));
          }
          renderManager();
        });
        row.appendChild(delBtn);
      }

      listEl.appendChild(row);
    });
  }

  sheet.querySelectorAll('[data-pmgr-dim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDim = btn.dataset.pmgrDim;
      confirmDeleteId = null;
      renderManager();
    });
  });

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    confirmDeleteId = null;
    const res = addPaperTag(activeDim, newInput.value);
    if (!res.ok) {
      showToast(res.error);
      newInput.focus();
      return;
    }
    newInput.value = '';
    showToast(t('paperMgr.toastAdded', { name: res.tag.name }));
    renderManager();
    newInput.focus();
  });

  renderManager();
}

/* ---------- 3C. Ink Color Families Manager Modal ---------- */

export function openInkColorsModal() {
  let confirmDeleteId = null;

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('colorMgr.title'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <div class="modal-body">
      <form class="tag-mgr-add" id="color-mgr-add-form" autocomplete="off">
        <input type="color" id="color-mgr-new-hex" class="tag-color-input" value="#467378" aria-label="Hex">
        <input type="text" id="color-mgr-new-input" class="input-field" maxlength="30" placeholder="${escapeHtml(t('colorMgr.phName'))}">
        <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t('colorMgr.btnAdd'))}</button>
      </form>

      <p class="form-hint" style="margin:0;">${escapeHtml(t('colorMgr.note'))}</p>

      <div class="tag-mgr-list" id="color-mgr-list"></div>
    </div>

    <div class="modal-footer">
      <button type="button" class="btn btn-primary btn-sm" data-close-modal>${escapeHtml(t('common.close'))}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const addForm = sheet.querySelector('#color-mgr-add-form');
  const hexInput = sheet.querySelector('#color-mgr-new-hex');
  const newInput = sheet.querySelector('#color-mgr-new-input');
  const listEl = sheet.querySelector('#color-mgr-list');

  function renderRows() {
    const st = getState();
    const colors = st.inkColors || [];
    const inks = st.inks || [];
    const fallbackLabel = getFamilyLabel('other', colors);

    listEl.innerHTML = '';
    colors.forEach((col) => {
      const label = getFamilyLabel(col.id, colors);
      const count = inks.filter((i) => i.family === col.id).length;
      const isProtected = col.id === 'other';

      const row = document.createElement('div');
      row.className = 'tag-mgr-row';

      const swatchInput = document.createElement('input');
      swatchInput.type = 'color';
      swatchInput.className = 'tag-color-input';
      swatchInput.value = col.hex || '#5B6770';
      swatchInput.setAttribute('aria-label', `${label} Hex`);

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'tag-mgr-input';
      input.maxLength = 30;
      input.value = label;
      input.setAttribute('aria-label', label);

      const countEl = document.createElement('span');
      countEl.className = 'tag-mgr-count';
      countEl.textContent = t('colorMgr.itemCount', { n: count });

      const commitUpdate = () => {
        const res = renameInkColor(col.id, input.value, swatchInput.value);
        if (!res.ok) {
          showToast(res.error);
          input.value = label;
          swatchInput.value = col.hex || '#5B6770';
        } else if (!res.unchanged) {
          showToast(t('colorMgr.toastRenamed', { name: res.color.name }));
          renderRows();
        }
      };

      swatchInput.addEventListener('change', commitUpdate);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitUpdate();
        }
      });

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn btn-secondary btn-xs';
      renameBtn.textContent = t('colorMgr.btnRename');
      renameBtn.addEventListener('click', commitUpdate);

      row.append(swatchInput, input, countEl, renameBtn);

      if (isProtected) {
        const prot = document.createElement('span');
        prot.className = 'tag-mgr-protected';
        prot.textContent = t('colorMgr.protected');
        row.appendChild(prot);
      } else {
        const isConfirming = confirmDeleteId === col.id;
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = `btn btn-xs ${isConfirming ? 'btn-danger' : 'btn-ghost'}`;
        delBtn.textContent = isConfirming && count > 0
          ? t('colorMgr.confirmDeleteFallback', { n: count, target: fallbackLabel })
          : t('colorMgr.btnDelete');
        delBtn.addEventListener('click', () => {
          if (count > 0 && confirmDeleteId !== col.id) {
            confirmDeleteId = col.id;
            renderRows();
            return;
          }
          confirmDeleteId = null;
          const res = deleteInkColor(col.id);
          if (!res.ok) {
            showToast(res.error);
            return;
          }
          if (res.movedCount > 0) {
            showToast(t('colorMgr.toastDeletedMoved', {
              name: res.deletedLabel,
              n: res.movedCount,
              target: res.fallbackLabel
            }));
          } else {
            showToast(t('colorMgr.toastDeleted', { name: res.deletedLabel }));
          }
          renderRows();
        });
        row.appendChild(delBtn);
      }

      listEl.appendChild(row);
    });
  }

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    confirmDeleteId = null;
    const res = addInkColor(newInput.value, hexInput.value);
    if (!res.ok) {
      showToast(res.error);
      newInput.focus();
      return;
    }
    newInput.value = '';
    showToast(t('colorMgr.toastAdded', { name: res.color.name }));
    renderRows();
    newInput.focus();
  });

  renderRows();
}

/* ---------- 3C-2. Ink Traits Manager Modal ---------- */

export function openInkTraitsModal() {
  let confirmDeleteId = null;

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('traitMgr.title'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <div class="modal-body">
      <form class="tag-mgr-add" id="trait-mgr-add-form" autocomplete="off">
        <input type="text" id="trait-mgr-new-input" class="input-field" maxlength="30" placeholder="${escapeHtml(t('traitMgr.phName'))}">
        <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t('traitMgr.btnAdd'))}</button>
      </form>

      <p class="form-hint" style="margin:0;">${escapeHtml(t('traitMgr.note'))}</p>

      <div class="tag-mgr-list" id="trait-mgr-list"></div>

      <div id="trait-mgr-restore-wrap" hidden>
        <button type="button" class="btn btn-secondary btn-xs" id="trait-mgr-restore-btn">
          ${escapeHtml(t('traitMgr.btnRestoreDefaults'))}
        </button>
      </div>
    </div>

    <div class="modal-footer">
      <button type="button" class="btn btn-primary btn-sm" data-close-modal>${escapeHtml(t('common.close'))}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const addForm = sheet.querySelector('#trait-mgr-add-form');
  const newInput = sheet.querySelector('#trait-mgr-new-input');
  const listEl = sheet.querySelector('#trait-mgr-list');
  const restoreWrap = sheet.querySelector('#trait-mgr-restore-wrap');
  const restoreBtn = sheet.querySelector('#trait-mgr-restore-btn');

  function renderRows() {
    const st = getState();
    const traits = st.inkTraits || [];
    const inks = st.inks || [];

    const existingIds = new Set(traits.map((tr) => tr.id));
    const missingDefault = DEFAULT_INK_TRAITS.some((d) => !existingIds.has(d.id));
    if (restoreWrap) restoreWrap.hidden = !missingDefault;

    listEl.innerHTML = '';
    if (traits.length === 0) {
      const p = document.createElement('p');
      p.className = 'panel-desc';
      p.textContent = t('traitMgr.empty');
      listEl.appendChild(p);
      return;
    }

    traits.forEach((tr) => {
      const label = getInkTraitLabel(tr.id, traits);
      const count = inks.filter((i) => Array.isArray(i.traits) && i.traits.includes(tr.id)).length;

      const row = document.createElement('div');
      row.className = 'tag-mgr-row';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'tag-mgr-input';
      input.maxLength = 30;
      input.value = label;
      input.setAttribute('aria-label', label);

      const countEl = document.createElement('span');
      countEl.className = 'tag-mgr-count';
      countEl.textContent = t('traitMgr.itemCount', { n: count });

      const commitRename = () => {
        const res = renameInkTrait(tr.id, input.value);
        if (!res.ok) {
          showToast(res.error);
          input.value = label;
        } else if (!res.unchanged) {
          showToast(t('traitMgr.toastRenamed', { name: res.trait.name }));
          renderRows();
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitRename();
        }
      });

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn btn-secondary btn-xs';
      renameBtn.textContent = t('traitMgr.btnRename');
      renameBtn.addEventListener('click', commitRename);

      const isConfirming = confirmDeleteId === tr.id;
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = `btn btn-xs ${isConfirming ? 'btn-danger' : 'btn-ghost'}`;
      delBtn.textContent = isConfirming && count > 0
        ? t('traitMgr.confirmDeleteUsed', { n: count })
        : t('traitMgr.btnDelete');
      delBtn.addEventListener('click', () => {
        if (count > 0 && confirmDeleteId !== tr.id) {
          confirmDeleteId = tr.id;
          renderRows();
          return;
        }
        confirmDeleteId = null;
        const res = deleteInkTrait(tr.id);
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        if (res.removedCount > 0) {
          showToast(t('traitMgr.toastDeletedRemoved', { name: res.deletedLabel, n: res.removedCount }));
        } else {
          showToast(t('traitMgr.toastDeleted', { name: res.deletedLabel }));
        }
        renderRows();
      });

      row.append(input, countEl, renameBtn, delBtn);
      listEl.appendChild(row);
    });
  }

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    confirmDeleteId = null;
    const res = addInkTrait(newInput.value);
    if (!res.ok) {
      showToast(res.error);
      newInput.focus();
      return;
    }
    newInput.value = '';
    showToast(t('traitMgr.toastAdded', { name: res.trait.name }));
    renderRows();
    newInput.focus();
  });

  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      restoreDefaultInkTraits();
      showToast(t('traitMgr.toastRestored'));
      renderRows();
    });
  }

  renderRows();
}

/* ---------- 3D. Add / Edit Custom Achievement Modal ---------- */

export function openCustomAchievementModal(existingAch = null) {
  const isEdit = Boolean(existingAch);
  const initial = existingAch || {
    title: '',
    metric: 'ink_ml',
    target: 10
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(isEdit ? t('customAch.modalEditTitle') : t('customAch.modalAddTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="custom-ach-form" class="modal-body">
      <div class="form-field">
        <label class="form-label" for="cach-title">${escapeHtml(t('customAch.fieldTitle'))}</label>
        <input type="text" id="cach-title" class="input-field" required maxlength="80" placeholder="${escapeHtml(t('customAch.fieldTitlePh'))}" value="${escapeHtml(initial.title)}">
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="cach-metric">${escapeHtml(t('customAch.fieldMetric'))}</label>
          <select id="cach-metric" class="input-field">
            ${ACHIEVEMENT_METRICS.map(
              (m) => `<option value="${m}" ${m === initial.metric ? 'selected' : ''}>${escapeHtml(t(`customAch.metric.${m}`))}</option>`
            ).join('')}
          </select>
        </div>

        <div class="form-field">
          <label class="form-label" for="cach-target">${escapeHtml(t('customAch.fieldTarget'))}</label>
          <input type="number" id="cach-target" class="input-field" min="0.1" step="any" required value="${escapeHtml(initial.target)}">
        </div>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="custom-ach-form" class="btn btn-primary">${escapeHtml(isEdit ? t('common.save') : t('customAch.btnAdd'))}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  const metricSel = sheet.querySelector('#cach-metric');
  const targetInput = sheet.querySelector('#cach-target');

  const syncStep = () => {
    const isMl = metricSel.value === 'ink_ml';
    targetInput.min = isMl ? '0.1' : '1';
    targetInput.step = isMl ? 'any' : '1';
  };
  metricSel.addEventListener('change', syncStep);
  syncStep();

  sheet.querySelector('#custom-ach-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = {
      title: sheet.querySelector('#cach-title').value,
      metric: metricSel.value,
      target: targetInput.value
    };
    const res = isEdit
      ? updateCustomAchievement(existingAch.id, payload)
      : addCustomAchievement(payload);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    showToast(t(isEdit ? 'customAch.toastUpdated' : 'customAch.toastAdded', { name: res.achievement.title }));
    closeModal();
  });
}

/* ---------- 4. Add / Edit Inventory Ink Modal ---------- */

export function openInkModal(existingInk = null) {
  const isEdit = Boolean(existingInk);
  const { pens = [], inkColors = [] } = getState();
  const defaultFamily = inkColors.some((c) => c.id === 'blue-black')
    ? 'blue-black'
    : (inkColors[0]?.id || 'other');
  const initial = existingInk || {
    brand: '',
    name: '',
    family: defaultFamily,
    hex: '#22495A',
    capacityMl: 50,
    remainingMl: 50,
    remainingPct: 100,
    isInked: false,
    note: ''
  };

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(isEdit ? t('modal.inkEditTitle') : t('modal.inkAddTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="ink-form" class="modal-body">
      ${renderColorExtractorSection(initial.hex)}

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-brand">${escapeHtml(t('modal.brand'))}</label>
          <input type="text" id="field-brand" name="brand" class="input-field" required placeholder="${escapeHtml(t('modal.brandPlaceholder'))}" value="${escapeHtml(initial.brand)}">
        </div>
        <div class="form-field">
          <label class="form-label" for="field-name">${escapeHtml(t('modal.inkName'))}</label>
          <input type="text" id="field-name" name="name" class="input-field" required placeholder="${escapeHtml(t('modal.inkNamePlaceholder'))}" value="${escapeHtml(initial.name)}">
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-family">${escapeHtml(t('modal.family'))}</label>
          <select id="field-family" name="family" class="input-field">
            ${renderFamilyOptions(initial.family)}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="field-capacity">${escapeHtml(t('modal.capacityMl'))}</label>
          <input type="number" id="field-capacity" name="capacityMl" class="input-field" min="1" max="1000" step="0.5" required value="${escapeHtml(initial.capacityMl)}">
        </div>
      </div>

      ${renderTraitPickerSection(initial.traits || [])}

      <div class="form-field">
        <div class="form-label">
          <label for="field-remaining">${escapeHtml(t('modal.remainingPct'))}</label>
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
        <span>${escapeHtml(t('modal.isInked'))}</span>
      </label>

      ${
        !isEdit
          ? `
        <div id="inline-pen-panel" class="sub-panel" ${initial.isInked ? '' : 'hidden'}>
          <div class="form-field">
            <label class="form-label" for="inline-pen-choice">${escapeHtml(t('modal.inlinePenLabel'))}</label>
            <select id="inline-pen-choice" class="input-field">
              <option value="__none__">${escapeHtml(t('modal.inlinePenNone'))}</option>
              ${pens
                .map(
                  (p) => `
                <option value="${escapeHtml(p.id)}">
                  ${escapeHtml(formatPenDisplayName(p))} · ${formatMl(p.fillCapacityMl)} ml
                </option>
              `
                )
                .join('')}
              <option value="__new__">${escapeHtml(t('modal.inlinePenNew'))}</option>
            </select>
          </div>

          <div id="inline-new-pen-fields" class="form-grid" hidden>
            <div class="form-row-2">
              <div class="form-field">
                <label class="form-label" for="inline-new-pen-name">${escapeHtml(t('modal.inlinePenName'))}</label>
                <input type="text" id="inline-new-pen-name" class="input-field" placeholder="${escapeHtml(t('modal.inlinePenNamePh'))}">
              </div>
              <div class="form-field">
                <label class="form-label" for="inline-new-pen-cap">${escapeHtml(t('modal.inlinePenCap'))}</label>
                <input type="number" id="inline-new-pen-cap" class="input-field" min="0.05" max="20" step="0.05" value="0.8">
              </div>
            </div>
          </div>

          <label class="checkbox-row" id="inline-deduct-row" style="padding:8px 10px;" hidden>
            <input type="checkbox" id="inline-deduct-check" checked>
            <span id="inline-deduct-label"></span>
          </label>
        </div>
      `
          : ''
      }

      <div class="form-field">
        <label class="form-label" for="field-note">${escapeHtml(t('modal.noteOptional'))}</label>
        <textarea id="field-note" name="note" class="input-field" rows="2" placeholder="${escapeHtml(t('modal.inkNotePh'))}">${escapeHtml(initial.note)}</textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="ink-form" class="btn btn-primary">${escapeHtml(isEdit ? t('common.save') : t('modal.btnAddInk'))}</button>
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
    remMlHint.textContent = t('modal.remainingApprox', { ml: formatMl(ml) });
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
      inlineDeductLabel.textContent = t('modal.inlineDeduct', { ml });
    } else if (val !== '__none__') {
      const chosen = pens.find((p) => p.id === val);
      const ml = chosen ? formatMl(chosen.fillCapacityMl) : '0.8';
      inlineDeductLabel.textContent = t('modal.inlineDeduct', { ml });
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
      showToast(t('modal.invalidHex'));
      return;
    }

    const payload = {
      brand: sheet.querySelector('#field-brand').value,
      name: sheet.querySelector('#field-name').value,
      family: sheet.querySelector('#field-family').value,
      traits: readSelectedTraits(sheet),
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
      showToast(t('modal.toastInkUpdated', { name: payload.name }));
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
            showToast(t('modal.toastInkAddedDeducted', { pen: penName, ml: formatMl(r.deductedMl) }));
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
          showToast(t('modal.toastInkAddedDeducted', { pen: formatPenDisplayName(r.pen), ml: formatMl(r.deductedMl) }));
          closeModal();
          return;
        }
      }
    }

    showToast(t('modal.toastInkAdded', { name: payload.name }));
    closeModal();
  });
}

/* ---------- 5. Add Hold List Modal (Neutral Tone + Live Same-Family Comparison) ---------- */

export function openWishlistModal() {
  const { inkColors = [] } = getState();
  const defaultFamily = inkColors.some((c) => c.id === 'blue-black')
    ? 'blue-black'
    : (inkColors[0]?.id || 'other');
  const defaultHex = '#284C5E';

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('modal.holdAddTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="wishlist-form" class="modal-body">
      ${renderColorExtractorSection(defaultHex, t('extractor.holdNote'))}

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label" for="field-brand">${escapeHtml(t('modal.brand'))}</label>
          <input type="text" id="field-brand" name="brand" class="input-field" required placeholder="${escapeHtml(t('modal.brandPlaceholder'))}">
        </div>
        <div class="form-field">
          <label class="form-label" for="field-name">${escapeHtml(t('modal.holdNameLabel'))}</label>
          <input type="text" id="field-name" name="name" class="input-field" required placeholder="${escapeHtml(t('modal.holdNamePh'))}">
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="field-family">${escapeHtml(t('modal.holdFamilyLabel'))}</label>
        <select id="field-family" name="family" class="input-field">
          ${renderFamilyOptions(defaultFamily)}
        </select>
      </div>

      ${renderTraitPickerSection([])}

      <div id="live-compare-mount">
        ${renderSameFamilyCompareHtml(defaultFamily, defaultHex)}
      </div>

      <div class="form-field">
        <label class="form-label" for="field-note">${escapeHtml(t('modal.holdNoteLabel'))}</label>
        <textarea id="field-note" name="note" class="input-field" rows="2" placeholder="${escapeHtml(t('modal.holdNotePh'))}"></textarea>
      </div>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('modal.holdCancelBtn'))}</button>
      <button type="submit" form="wishlist-form" class="btn btn-primary">
        ${ICONS.hourglass}
        <span>${escapeHtml(t('modal.holdSubmitBtn', { days: COOLDOWN_DAYS }))}</span>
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
      showToast(t('modal.invalidHex'));
      return;
    }
    const item = addWishlistItem({
      brand: sheet.querySelector('#field-brand').value,
      name: sheet.querySelector('#field-name').value,
      family: familySelect.value,
      traits: readSelectedTraits(sheet),
      hex,
      note: sheet.querySelector('#field-note').value
    });
    showToast(t('hold.toastAdded', { name: item.name, days: COOLDOWN_DAYS }));
    closeModal();
  });
}

/* ---------- 6. Promote Matured Hold Item to Inventory ---------- */

export function openPromoteModal(wishlistItem) {
  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('modal.promoteTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>

    <form id="promote-form" class="modal-body">
      <div class="compare-pair">
        <div class="swatch-chip" style="width:44px;height:44px;background-color:${escapeHtml(wishlistItem.hex)};"></div>
        <div class="compare-info">
          <div class="compare-ink-name">${escapeHtml(wishlistItem.brand)} · ${escapeHtml(wishlistItem.name)}</div>
          <div class="compare-ink-meta">${escapeHtml(t('modal.promoteMeta', { hex: wishlistItem.hex, days: COOLDOWN_DAYS }))}</div>
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="promote-capacity">${escapeHtml(t('modal.promoteCap'))}</label>
        <input type="number" id="promote-capacity" class="input-field" min="1" max="1000" step="0.5" value="30" required>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="promote-inked">
        <span style="display:inline-flex;width:14px;height:14px;">${ICONS.nib}</span>
        <span>${escapeHtml(t('modal.promoteInked'))}</span>
      </label>
    </form>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="submit" form="promote-form" class="btn btn-primary">${escapeHtml(t('modal.promoteSubmit'))}</button>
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
    showToast(t('modal.toastPromoted', { name: res.ink.name }));
    closeModal();
  });
}

/* ---------- 7. Cumulative Consumption History Modal (Hall of Finished) ---------- */

export function openItemHistoryModal(archivedItem) {
  const history = getItemConsumptionHistory(archivedItem.id);
  const isInk = archivedItem.category === 'ink';
  const formatDate = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const summaryLine = isInk
    ? t('ach.historyTotalInk', { cap: formatMl(archivedItem.capacityMl), logged: formatMl(history.netTotal), n: history.count })
    : t('ach.historyTotalPaper', { total: archivedItem.totalSheets, logged: history.netTotal, n: history.count });

  const headerVisual = isInk
    ? `<span class="finished-swatch" style="background-color:${escapeHtml(archivedItem.hex)};"></span>`
    : `<span class="finished-paper-icon">${ICONS.paper}</span>`;

  const displayName = isInk ? `${archivedItem.brand} · ${archivedItem.name}` : archivedItem.name;

  const entriesHtml = history.entries.length === 0
    ? `<p class="panel-desc">${escapeHtml(t('ach.historyNoLogs'))}</p>`
    : `
      <div class="log-list">
        ${history.entries
          .map((e) => {
            const amount = isInk
              ? `${e.delta > 0 ? '-' : '+'}${formatMl(Math.abs(e.delta))} ml`
              : `${e.delta > 0 ? '-' : '+'}${Math.abs(e.delta)} ${t('papers.unitSheet')}`;
            const detail = isInk && e.meta?.pen
              ? `${formatDate(e.timestamp)} · ${e.meta.pen}`
              : formatDate(e.timestamp);
            return `
              <div class="log-item">
                <div class="log-main">
                  <div class="log-line">${escapeHtml(detail)}</div>
                </div>
                <span class="log-amount">${escapeHtml(amount)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(t('ach.historyTitle'))}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>
    <div class="modal-body">
      <div class="compare-pair">
        ${headerVisual}
        <div class="compare-info">
          <div class="compare-ink-name">${escapeHtml(displayName)}</div>
          <div class="compare-ink-meta">${escapeHtml(summaryLine)}</div>
          <div class="compare-ink-meta">${escapeHtml(t('ach.archivedOn', { date: formatDate(archivedItem.archivedAt) }))}</div>
        </div>
      </div>
      ${entriesHtml}
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.close'))}</button>
    </div>
  `);
}

/* ---------- 8. Minimalist Confirm Dialog ---------- */

export function openConfirmModal({ title, message, confirmLabel = t('common.confirm'), danger = false, onConfirm }) {
  openModalShell(`
    <div class="modal-header">
      <h2 class="modal-title" id="modal-title">${escapeHtml(title)}</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${ICONS.close}</button>
    </div>
    <div class="modal-body">
      <p class="panel-desc" style="color:var(--ink-primary);">${escapeHtml(message)}</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(t('common.cancel'))}</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHtml(confirmLabel)}</button>
    </div>
  `);

  const { sheet } = getModalElements();
  sheet.querySelector('#confirm-ok-btn').addEventListener('click', () => {
    closeModal();
    if (onConfirm) onConfirm();
  });
}
