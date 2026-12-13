/* LocalRead Android WebView bridge served at https://appassets.androidplatform.net/assets/bridge/bridge.js */
(function () {
  'use strict';

  let scrollTimer = null;

  function notifyProgress() {
    if (!window.LocalReadReader || !window.AndroidBridge) return;
    const progress = window.LocalReadReader.computeScrollProgress();
    window.AndroidBridge.onProgressChanged(progress.fraction, progress.position);
  }

  window.addEventListener(
    'scroll',
    function () {
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(notifyProgress, 350);
    },
    { passive: true }
  );

  window.LocalReadAndroid = {
    captureSelection: function () {
      if (!window.LocalReadReader || !window.AndroidBridge) return;
      const descriptor = window.LocalReadReader.describeSelection();
      if (descriptor) {
        window.AndroidBridge.onSelectionCaptured(JSON.stringify(descriptor));
      }
    },
  };
})();
