// Data Management View: JSON Export / Import Backup, Sample Dataset, and Reset
import { ICONS } from '../constants.js';
import { parseAndValidateBackup } from '../storage.js';
import {
  clearAllData,
  exportBackupJson,
  getInventoryStats,
  getPenStats,
  getState,
  importBackupData,
  loadSampleDataset
} from '../store.js';
import { openConfirmModal } from './inkModal.js';
import { escapeHtml, showToast } from './toast.js';

let pendingImport = null;

function formatDateTime(tsOrIso) {
  if (!tsOrIso) return '尚無記錄';
  const d = new Date(tsOrIso);
  if (Number.isNaN(d.getTime())) return '尚無記錄';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderDataView(container) {
  const state = getState();
  const invStats = getInventoryStats();
  const penStats = getPenStats();

  const importPreviewHtml = pendingImport
    ? `
      <div class="import-preview">
        <p><strong>已讀取備份檔：</strong>${escapeHtml(pendingImport.fileName)}</p>
        <p>
          包含 <strong>${pendingImport.summary.inkCount}</strong> 瓶墨水、
          <strong>${pendingImport.summary.penCount}</strong> 支鋼筆、
          <strong>${pendingImport.summary.logCount}</strong> 筆上墨紀錄、
          <strong>${pendingImport.summary.wishlistCount}</strong> 筆冷靜清單
          ${pendingImport.summary.exportedAt ? `（匯出於 ${escapeHtml(formatDateTime(pendingImport.summary.exportedAt))}）` : ''}
        </p>
        <div class="panel-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="confirm-import-merge">
            合併匯入（保留現有）
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-action="confirm-import-replace">
            覆蓋目前資料
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-import">
            取消
          </button>
        </div>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="summary-strip summary-strip-4" aria-label="資料摘要">
      <div class="summary-cell">
        <span class="summary-label">墨水庫</span>
        <span class="summary-value">${invStats.totalBottles}<small>瓶</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">鋼筆清單</span>
        <span class="summary-value">${penStats.totalPens}<small>支</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">冷靜清單</span>
        <span class="summary-value">${state.wishlist.length}<small>筆</small></span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">滅火紀錄</span>
        <span class="summary-value">${state.stats?.extinguishedCount || 0}<small>次</small></span>
      </div>
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.download}<span>一鍵匯出 JSON 備份</span></h2>
      <p class="panel-desc">
        所有資料（墨水庫、鋼筆與上墨容量、上墨紀錄、冷靜清單）皆儲存在此瀏覽器的 <code>localStorage</code>，不會上傳至任何伺服器。匯出 JSON 檔後即可傳送至手機或電腦進行同步備份。
      </p>
      <p class="form-hint">最後更新時間：${escapeHtml(formatDateTime(state.updatedAt))}</p>
      <div class="panel-actions">
        <button type="button" class="btn btn-primary" data-action="export-json">
          ${ICONS.download}
          <span>下載 JSON 備份檔</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.upload}<span>匯入 JSON 備份</span></h2>
      <p class="panel-desc">
        選擇先前匯出的 <code>.json</code> 檔案，可選擇「合併匯入」或「覆蓋目前資料」，安全同步跨裝置記錄。
      </p>
      <div class="panel-actions">
        <label class="btn btn-secondary" for="json-import-input">
          ${ICONS.upload}
          <span>選擇 JSON 檔案</span>
        </label>
        <input type="file" id="json-import-input" class="upload-input-hidden" accept="application/json,.json">
      </div>
      ${importPreviewHtml}
    </div>

    <div class="panel-card">
      <h2 class="panel-title">${ICONS.archive}<span>其他管理選項</span></h2>
      <p class="panel-desc">初次使用可載入範例墨水、鋼筆與冷靜清單體驗完整功能；或清空本機全部資料重新開始。</p>
      <div class="panel-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="load-sample-data">
          載入範例資料
        </button>
        <button type="button" class="btn btn-danger btn-sm" data-action="clear-all-data">
          清空全部本機資料
        </button>
      </div>
    </div>
  `;

  bindDataEvents(container);
}

function bindDataEvents(container) {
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

      showToast(`已匯出備份檔：${filename}`);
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
        showToast('讀取檔案失敗，請再試一次。');
      }
      fileInput.value = '';
    });
  }

  const mergeBtn = container.querySelector('[data-action="confirm-import-merge"]');
  if (mergeBtn && pendingImport) {
    mergeBtn.addEventListener('click', () => {
      importBackupData(pendingImport.data, 'merge');
      pendingImport = null;
      showToast('已完成合併匯入');
    });
  }

  const replaceBtn = container.querySelector('[data-action="confirm-import-replace"]');
  if (replaceBtn && pendingImport) {
    replaceBtn.addEventListener('click', () => {
      importBackupData(pendingImport.data, 'replace');
      pendingImport = null;
      showToast('已以備份檔覆蓋目前資料');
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
      if (current.inks.length > 0 || current.wishlist.length > 0 || (current.pens || []).length > 0) {
        openConfirmModal({
          title: '載入範例資料',
          message: '載入範例資料會覆蓋目前本機的墨水庫、鋼筆與冷靜清單，建議先匯出 JSON 備份。確定要繼續嗎？',
          confirmLabel: '載入範例',
          danger: true,
          onConfirm: () => {
            loadSampleDataset();
            showToast('已載入範例資料');
          }
        });
      } else {
        loadSampleDataset();
        showToast('已載入範例資料');
      }
    });
  }

  const clearBtn = container.querySelector('[data-action="clear-all-data"]');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      openConfirmModal({
        title: '清空全部資料',
        message: '確定要刪除本機儲存的所有墨水、鋼筆與冷靜清單嗎？建議先下載 JSON 備份。',
        confirmLabel: '確定清空',
        danger: true,
        onConfirm: () => {
          pendingImport = null;
          clearAllData();
          showToast('已清空本機全部資料');
        }
      });
    });
  }
}
