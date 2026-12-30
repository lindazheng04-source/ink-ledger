// Main Application Controller: 4-Tab Switching, Icon Mounting, and Store Subscription
import { ICONS } from './constants.js';
import { getState, subscribe } from './store.js';
import { renderInventoryView } from './ui/inventoryView.js';
import { renderPensView } from './ui/pensView.js';
import { renderWishlistView } from './ui/wishlistView.js';
import { renderDataView } from './ui/dataView.js';
import { openInkModal, openPenModal, openWishlistModal } from './ui/inkModal.js';

let activeTab = 'inventory';

const views = {
  inventory: document.getElementById('view-inventory'),
  pens: document.getElementById('view-pens'),
  wishlist: document.getElementById('view-wishlist'),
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

function updateHeaderAction() {
  const addBtn = document.getElementById('header-add-btn');
  const addLabel = document.getElementById('header-add-label');
  if (!addBtn || !addLabel) return;

  if (activeTab === 'inventory') {
    addBtn.hidden = false;
    addLabel.textContent = '記錄墨水';
  } else if (activeTab === 'pens') {
    addBtn.hidden = false;
    addLabel.textContent = '新增鋼筆';
  } else if (activeTab === 'wishlist') {
    addBtn.hidden = false;
    addLabel.textContent = '加入冷靜清單';
  } else {
    addBtn.hidden = true;
  }
}

function updateTabCounts() {
  const { inks = [], pens = [], wishlist = [] } = getState();
  const invCount = document.getElementById('top-count-inventory');
  const penCount = document.getElementById('top-count-pens');
  const wishCount = document.getElementById('top-count-wishlist');
  if (invCount) invCount.textContent = String(inks.length);
  if (penCount) penCount.textContent = String(pens.length);
  if (wishCount) wishCount.textContent = String(wishlist.length);
}

function renderActiveView() {
  updateTabCounts();
  updateHeaderAction();

  if (activeTab === 'inventory') {
    renderInventoryView(views.inventory);
  } else if (activeTab === 'pens') {
    renderPensView(views.pens);
  } else if (activeTab === 'wishlist') {
    renderWishlistView(views.wishlist);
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

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  const headerAddBtn = document.getElementById('header-add-btn');
  if (headerAddBtn) {
    headerAddBtn.addEventListener('click', () => {
      if (activeTab === 'pens') {
        openPenModal(null);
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

  renderActiveView();
}

init();
