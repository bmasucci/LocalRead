/* LocalRead Web iframe bridge (web equivalent of Android bridge.js) */
(function () {
  'use strict';

  let scrollTimer = null;

  function post(type, payload) {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage({ source: 'localread-reader', type: type, payload: payload }, '*');
  }

  function notifyProgress() {
    if (!window.LocalReadReader) return;
    const progress = window.LocalReadReader.computeScrollProgress();
    post('progress', progress);
  }

  window.addEventListener(
    'scroll',
    function () {
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(notifyProgress, 350);
    },
    { passive: true }
  );

  window.addEventListener('message', function (event) {
    const msg = event.data;
    if (!msg || msg.source !== 'localread-host' || !window.LocalReadReader) return;

    if (msg.type === 'captureSelection') {
      const descriptor = window.LocalReadReader.describeSelection();
      if (descriptor) {
        post('selection', descriptor);
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
      } else {
        post('selectionEmpty', null);
      }
    } else if (msg.type === 'applyPreferences') {
      window.LocalReadReader.applyPreferences(msg.payload);
    } else if (msg.type === 'applyHighlights') {
      window.LocalReadReader.applyHighlights(msg.payload || []);
    } else if (msg.type === 'restoreProgress') {
      window.LocalReadReader.restoreProgress(msg.payload);
    }
  });

  window.addEventListener('load', function () {
    post('ready', null);
  });
})();
