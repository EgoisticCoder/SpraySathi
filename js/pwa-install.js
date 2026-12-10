/* Early synchronous capture for beforeinstallprompt before ES modules finish loading. */
(function () {
  if (typeof window === 'undefined') return;
  window.__spraySathiInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.__spraySathiInstallPrompt = event;
    window.dispatchEvent(new CustomEvent('spraysathi:installready'));
  });
  window.addEventListener('appinstalled', function () {
    window.__spraySathiInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('spraysathi:installed'));
  });
})();
