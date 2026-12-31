// Data Management View: JSON Export / Import Backup (incl. Paper Sizes, Usage Logs, & Archives)
import { ICONS } from '../constants.js';
import { t } from '../i18n.js';
import { parseAndValidateBackup } from '../storage.js';
import {
  clearAllData,
  exportBackupJson,
  getBackupReminderStatus,
  getInventoryStats,
  getPenStats,
  getState,
  importBackupData,
  loadSampleDataset
} from '../store.js';
import { openConfirmModal, openInkColorsModal, openInkTraitsModal, openPaperCategoriesModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

let pendingImport = null;

function formatDateTime(tsOrIso) {
  if (!tsOrIso) return t('common.none');
  const d = new Date(tsOrIso);
  if (Number.isNaN(d.getTime())) return t('common.none');
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderDataView(container) {
  const state = getState();
  const invStats = getInventoryStats();
  const penStats = getPenStats();
  const paperCount = (state.papers || []).length;
  const archivedCount = (state.archivedItems || []).length;
  const backupStatus = getBackupReminderStatus();
  const lastBackupText = backupStatus.daysSince === null
    ? t('backup.lastNever')
    : t('backup.lastDays', { n: backupStatus.daysSince });
  const backupReminderHtml = `
    <span class="backup-reminder-inline">
      <span>${escapeHtml(lastBackupText)}</span>
      ${
        backupStatus.needsReminder
          ? `<span class="backup-reminder-warn"> · ${escapeHtml(t('backup.suggest'))}</span>`
          : ''
      }
    </span>
  `;

  const importPreviewHtml = pendingImport
    ? `
      <div class="import-preview">
        <p><strong>${escapeHtml(t('data.previewFile'))}</strong> ${escapeHtml(pendingImport.fileName)}</p>
        <p>
          ${escapeHtml(
            t('data.previewSummary', {
              inks: pendingImport.summary.inkCount,
              traits: pendingImport.summary.traitCount ?? 0,
              pens: pendingImport.summary.penCount,
              papers: pendingImport.summary.paperCount,
              hold: pendingImport.summary.wishlistCount,
              archived: pendingImport.summary.archivedCount,
              logs: pendingImport.summary.logCount
            })
          )}
          ${
            pendingImport.summary.exportedAt
              ? escapeHtml(t('data.previewExportedAt', { time: formatDateTime(pendingImport.summary.exportedAt) }))
              : ''
          }
        </p>
        <div class="panel-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="confirm-import-merge">
            ${escapeHtml(t('data.btnMerge'))}
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-action="confirm-import-replace">
            ${escapeHtml(t('data.btnReplace'))}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-import">
            ${escapeHtml(t('common.cancel'))}
          </button>
        </div>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="summary-strip summary-strip-4" aria-label="${escapeHtml(t('nav.data'))}">
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('data.statInks'))}</span>
        <span class="summary-value">${invStats.totalBottles}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('data.statPens'))}</span>
        <span class="summary-value">${penStats.totalPens}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('data.statPapers'))}</span>
        <span class="summary-value">${paperCount}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">${escapeHtml(t('data.statArchived'))}</span>
        <span class="summary-value">${archivedCount}</span>
      </div>
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.download}<span>${escapeHtml(t('data.exportTitle'))}</span></h2>
      <p class="panel-desc">${escapeHtml(t('data.exportDesc'))}</p>
      <p class="form-hint">${escapeHtml(t('data.lastUpdated', { time: formatDateTime(state.updatedAt) }))}</p>
      <div class="panel-actions" style="align-items:center;">
        <button type="button" class="btn btn-primary" data-action="export-json">
          ${ICONS.download}
          <span>${escapeHtml(t('data.btnExport'))}</span>
        </button>
        ${backupReminderHtml}
      </div>
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.upload}<span>${escapeHtml(t('data.importTitle'))}</span></h2>
      <p class="panel-desc">${escapeHtml(t('data.importDesc'))}</p>
      <div class="panel-actions">
        <label class="btn btn-secondary" for="json-import-input">
          ${ICONS.upload}
          <span>${escapeHtml(t('data.btnPickFile'))}</span>
        </label>
        <input type="file" id="json-import-input" class="upload-input-hidden" accept="application/json,.json">
      </div>
      ${importPreviewHtml}
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.archive}<span>${escapeHtml(t('data.otherTitle'))}</span></h2>
      <p class="panel-desc">${escapeHtml(t('data.otherDesc'))}</p>
      <div class="panel-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="manage-ink-colors">
          ${ICONS.sliders}
          <span>${escapeHtml(t('inv.manageColors'))}</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="manage-ink-traits">
          ${ICONS.sliders}
          <span>${escapeHtml(t('inv.manageTraits'))}</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="manage-paper-cats">
          ${ICONS.sliders}
          <span>${escapeHtml(t('papers.manageCats'))}</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="load-sample-data">
          ${escapeHtml(t('data.btnLoadSample'))}
        </button>
        <button type="button" class="btn btn-danger btn-sm" data-action="clear-all-data">
          ${escapeHtml(t('data.btnClearAll'))}
        </button>
      </div>
    </div>
  `;

  bindDataEvents(container);
}

function bindDataEvents(container) {
  const manageColorsBtn = container.querySelector('[data-action="manage-ink-colors"]');
  if (manageColorsBtn) {
    manageColorsBtn.addEventListener('click', () => openInkColorsModal());
  }

  const manageTraitsBtn = container.querySelector('[data-action="manage-ink-traits"]');
  if (manageTraitsBtn) {
    manageTraitsBtn.addEventListener('click', () => openInkTraitsModal());
  }

  const manageCatsBtn = container.querySelector('[data-action="manage-paper-cats"]');
  if (manageCatsBtn) {
    manageCatsBtn.addEventListener('click', () => openPaperCategoriesModal('layout'));
  }

  const exportBtn = container.querySelector('[data-action="export-json"]');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const jsonText = exportBackupJson();
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const filename = `ink-ledger-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;

      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast(t('data.toastExported', { filename }));
    });
  }

  const fileInput = container.querySelector('#json-import-input');
  if (fileInput) {
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const result = parseAndValidateBackup(text);
        if (!result.ok) {
          showToast(result.error);
          pendingImport = null;
        } else {
          pendingImport = {
            fileName: file.name,
            data: result.data,
            summary: result.summary
          };
        }
        renderDataView(container);
      } catch {
        showToast(t('data.toastReadError'));
      }
      fileInput.value = '';
    });
  }

  const mergeBtn = container.querySelector('[data-action="confirm-import-merge"]');
  if (mergeBtn && pendingImport) {
    mergeBtn.addEventListener('click', () => {
      importBackupData(pendingImport.data, 'merge');
      pendingImport = null;
      showToast(t('data.toastMerged'));
    });
  }

  const replaceBtn = container.querySelector('[data-action="confirm-import-replace"]');
  if (replaceBtn && pendingImport) {
    replaceBtn.addEventListener('click', () => {
      importBackupData(pendingImport.data, 'replace');
      pendingImport = null;
      showToast(t('data.toastReplaced'));
    });
  }

  const cancelBtn = container.querySelector('[data-action="cancel-import"]');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      pendingImport = null;
      renderDataView(container);
    });
  }

  const sampleBtn = container.querySelector('[data-action="load-sample-data"]');
  if (sampleBtn) {
    sampleBtn.addEventListener('click', () => {
      const current = getState();
      if (
        current.inks.length > 0 ||
        current.wishlist.length > 0 ||
        (current.pens || []).length > 0 ||
        (current.papers || []).length > 0 ||
        (current.archivedItems || []).length > 0
      ) {
        openConfirmModal({
          title: t('data.confirmSampleTitle'),
          message: t('data.confirmSampleMsg'),
          confirmLabel: t('data.confirmSampleBtn'),
          danger: true,
          onConfirm: () => {
            loadSampleDataset();
            showToast(t('data.toastSampleLoaded'));
          }
        });
      } else {
        loadSampleDataset();
        showToast(t('data.toastSampleLoaded'));
      }
    });
  }

  const clearBtn = container.querySelector('[data-action="clear-all-data"]');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      openConfirmModal({
        title: t('data.confirmClearTitle'),
        message: t('data.confirmClearMsg'),
        confirmLabel: t('data.confirmClearBtn'),
        danger: true,
        onConfirm: () => {
          pendingImport = null;
          clearAllData();
          showToast(t('data.toastCleared'));
        }
      });
    });
  }
}
