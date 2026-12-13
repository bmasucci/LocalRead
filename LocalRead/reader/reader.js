/* LocalRead standalone reader/reader.js
 * Implements W3C TextQuoteSelector & TextPositionSelector anchoring,
 * reading progress tracking, and theme/typography application inside Android WebView.
 */
(function (global) {
  'use strict';

  const CONTEXT_LENGTH = 32;

  function normalizeText(str) {
    return (str || '').replace(/\s+/g, ' ');
  }

  function getArticleRoot() {
    return document.getElementById('localread-article');
  }

  function getNormalizedFullText(root) {
    return normalizeText(root ? root.textContent : '');
  }

  function describeSelection() {
    const sel = window.getSelection();
    const root = getArticleRoot();
    if (!sel || sel.isCollapsed || !root) return null;

    const exact = normalizeText(sel.toString()).trim();
    if (!exact) return null;

    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return null;

    const preRange = document.createRange();
    preRange.selectNodeContents(root);
    preRange.setEnd(range.startContainer, range.startOffset);

    const beforeText = normalizeText(preRange.toString());
    const start = beforeText.length;
    const end = start + exact.length;
    const fullText = getNormalizedFullText(root);

    return {
      quote: {
        exact: exact,
        prefix: fullText.slice(Math.max(0, start - CONTEXT_LENGTH), start),
        suffix: fullText.slice(end, end + CONTEXT_LENGTH),
      },
      position: {
        start: start,
        end: end,
      },
    };
  }

  function applyPreferences(prefs) {
    if (!prefs) return;
    const docEl = document.documentElement;
    docEl.dataset.theme = prefs.theme || 'light';
    docEl.dataset.font = prefs.font || 'literata';
    docEl.dataset.fontSize = String(prefs.font_size || 4);
    docEl.dataset.width = String(prefs.width || 2);
    docEl.dataset.justify = prefs.justify ? 'true' : 'false';
  }

  function computeScrollProgress() {
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
    const fraction = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    const root = getArticleRoot();
    const totalChars = getNormalizedFullText(root).length;
    const position = Math.round(fraction * totalChars);
    return { fraction: Number(fraction.toFixed(4)), position: position };
  }

  function restoreProgress(progress) {
    if (!progress) return;
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    if (typeof progress.fraction === 'number') {
      window.scrollTo(0, Math.round(progress.fraction * maxScroll));
    }
  }

  global.LocalReadReader = {
    describeSelection: describeSelection,
    applyPreferences: applyPreferences,
    computeScrollProgress: computeScrollProgress,
    restoreProgress: restoreProgress,
  };
})(window);
