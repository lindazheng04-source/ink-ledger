// Main Application Controller: 6-Tab Switching, Trilingual Switcher, Icon Mounting, and Store Subscription
import { ICONS } from './constants.js';
import { getLanguage, setLanguage, subscribeLanguage, t } from './i18n.js';
import { getBackupReminderStatus, getState, subscribe } from './store.js';
import { renderInventoryView } from './ui/inventoryView.js';
import { renderPensView } from './ui/pensView.js';
import { renderPapersView } from './ui/papersView.js';
import { renderWishlistView } from './ui/wishlistView.js';
import { renderAchievementsView } from './ui/achievementsView.js';
import { renderDataView } from './ui/dataView.js';
import {
  openInkModal,
  openPaperModal,
  openPenModal,
  openWishlistModal
} from './ui/inkModal.js';

let activeTab = 'inventory';

const views = {
  inventory: document.getElementById('view-inventory'),
  pens: document.getElementById('view-pens'),
  papers: document.getElementById('view-papers'),
  wishlist: document.getElementById('view-wishlist'),
  achievements: document.getElementById('view-achievements'),
  data: document.getElementById('view-data')
};

function mountStaticIcons() {
  const brandIcon = document.getElementById('brand-icon');
  if (brandIcon) brandIcon.innerHTML = ICONS.nib;

  const addIcon = document.getElementById('header-add-icon');
  if (addIcon) addIcon.innerHTML = ICONS.plus;

  document.querySelectorAll('[data-icon]').forEach((el) => {
    const iconName = el.dataset.icon;
    if (ICONS[iconName]) {
      el.innerHTML = ICONS[iconName];
    }
  });
}

function updateChromeLanguage() {
  const lang = getLanguage();
  document.documentElement.lang = lang;
  document.title = t('app.pageTitle');

  const brandTitle = document.getElementById('brand-title');
  const brandSubtitle = document.getElementById('brand-subtitle');
  if (brandTitle) brandTitle.textContent = t('app.title');
  if (brandSubtitle) brandSubtitle.textContent = t('app.subtitle');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });

  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.lang === lang);
  });
}

function updateHeaderAction() {
  const addBtn = document.getElementById('header-add-btn');
  const addLabel = document.getElementById('header-add-label');
  if (!addBtn || !addLabel) return;

  if (activeTab === 'inventory') {
    addBtn.hidden = false;
    addLabel.textContent = t('header.addInk');
  } else if (activeTab === 'pens') {
    addBtn.hidden = false;
    addLabel.textContent = t('header.addPen');
  } else if (activeTab === 'papers') {
    addBtn.hidden = false;
    addLabel.textContent = t('header.addPaper');
  } else if (activeTab === 'wishlist') {
    addBtn.hidden = false;
    addLabel.textContent = t('header.addHold');
  } else {
    addBtn.hidden = true;
  }
}

function updateTabCounts() {
  const { inks = [], pens = [], papers = [], wishlist = [], archivedItems = [] } = getState();
  const invCount = document.getElementById('top-count-inventory');
  const penCount = document.getElementById('top-count-pens');
  const paperCount = document.getElementById('top-count-papers');
  const wishCount = document.getElementById('top-count-wishlist');
  const achCount = document.getElementById('top-count-achievements');
  if (invCount) invCount.textContent = String(inks.length);
  if (penCount) penCount.textContent = String(pens.length);
  if (paperCount) paperCount.textContent = String(papers.length);
  if (wishCount) wishCount.textContent = String(wishlist.length);
  if (achCount) achCount.textContent = String(archivedItems.length);
}

function updateFooterBackupReminder() {
  const footer = document.getElementById('app-footer');
  if (!footer) return;
  const status = getBackupReminderStatus();
  const lastText = status.daysSince === null
    ? t('backup.lastNever')
    : t('backup.lastDays', { n: status.daysSince });

  footer.innerHTML = '';
  const statusSpan = document.createElement('span');
  statusSpan.textContent = lastText;
  footer.appendChild(statusSpan);

  if (status.needsReminder) {
    const warnBtn = document.createElement('button');
    warnBtn.type = 'button';
    warnBtn.className = 'app-footer-warn';
    warnBtn.textContent = `· ${t('backup.suggest')}`;
    warnBtn.addEventListener('click', () => switchTab('data'));
    footer.appendChild(warnBtn);
  }
}

function renderActiveView() {
  updateTabCounts();
  updateHeaderAction();
  updateFooterBackupReminder();

  if (activeTab === 'inventory') {
    renderInventoryView(views.inventory);
  } else if (activeTab === 'pens') {
    renderPensView(views.pens);
  } else if (activeTab === 'papers') {
    renderPapersView(views.papers);
  } else if (activeTab === 'wishlist') {
    renderWishlistView(views.wishlist);
  } else if (activeTab === 'achievements') {
    renderAchievementsView(views.achievements);
  } else if (activeTab === 'data') {
    renderDataView(views.data);
  }
}

function switchTab(nextTab) {
  if (!views[nextTab]) return;
  activeTab = nextTab;

  Object.entries(views).forEach(([key, section]) => {
    const isCurrent = key === activeTab;
    section.hidden = !isCurrent;
    section.classList.toggle('is-active', isCurrent);
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === activeTab);
  });

  renderActiveView();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function init() {
  mountStaticIcons();
  updateChromeLanguage();

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  window.addEventListener('ink-ledger:switch-tab', (e) => {
    if (typeof e.detail === 'string') switchTab(e.detail);
  });

  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
  });

  const headerAddBtn = document.getElementById('header-add-btn');
  if (headerAddBtn) {
    headerAddBtn.addEventListener('click', () => {
      if (activeTab === 'pens') {
        openPenModal(null);
      } else if (activeTab === 'papers') {
        openPaperModal(null);
      } else if (activeTab === 'wishlist') {
        openWishlistModal();
      } else {
        openInkModal(null);
      }
    });
  }

  subscribe(() => {
    renderActiveView();
  });

  subscribeLanguage(() => {
    updateChromeLanguage();
    renderActiveView();
  });

  renderActiveView();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
