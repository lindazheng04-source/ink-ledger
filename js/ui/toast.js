// Shared UI helpers: HTML escaping and subtle minimalist toast

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, durationMs = 2600) {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  region.innerHTML = '';
  region.appendChild(toast);

  window.clearTimeout(region._timer);
  region._timer = window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}
