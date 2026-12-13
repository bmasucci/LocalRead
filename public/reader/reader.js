/* LocalRead standalone reader/reader.js
 * Implements W3C TextQuoteSelector & TextPositionSelector anchoring,
 * highlight rendering, reading progress tracking, and theme/typography application.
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
    docEl.dataset.fontSize = String(prefs.fontSize || prefs.font_size || 4);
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

  function clearHighlights() {
    const root = getArticleRoot();
    if (!root) return;
    const marks = root.querySelectorAll('mark[data-highlight-id]');
    marks.forEach(function (mark) {
      const parent = mark.parentNode;
      if (!parent) return;
      while (mark.firstChild) {
        parent.insertBefore(mark.firstChild, mark);
      }
      parent.removeChild(mark);
      parent.normalize();
    });
  }

  function highlightRange(root, startOffset, endOffset, highlight) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let currentOffset = 0;
    const segments = [];
    let node;

    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      const len = text.length;
      const nodeStart = currentOffset;
      const nodeEnd = nodeStart + len;
      if (nodeEnd > startOffset && nodeStart < endOffset) {
        segments.push({
          node: node,
          start: Math.max(0, startOffset - nodeStart),
          end: Math.min(len, endOffset - nodeStart),
        });
      }
      currentOffset = nodeEnd;
      if (currentOffset >= endOffset) break;
    }

    segments.forEach(function (seg) {
      const range = document.createRange();
      range.setStart(seg.node, seg.start);
      range.setEnd(seg.node, seg.end);
      const mark = document.createElement('mark');
      mark.dataset.highlightId = highlight.id;
      mark.dataset.highlightColor = highlight.color || 'yellow';
      if (highlight.comment) {
        mark.title = highlight.comment;
      }
      range.surroundContents(mark);
    });
  }

  function applyHighlights(highlights) {
    const root = getArticleRoot();
    if (!root) return;
    clearHighlights();
    if (!Array.isArray(highlights) || highlights.length === 0) return;

    const fullText = root.textContent || '';
    highlights.forEach(function (h) {
      if (!h || !h.quoteExact) return;
      let idx = -1;
      if (typeof h.startOffset === 'number' && h.startOffset >= 0) {
        const slice = fullText.slice(h.startOffset, h.startOffset + h.quoteExact.length);
        if (slice === h.quoteExact) {
          idx = h.startOffset;
        }
      }
      if (idx === -1) {
        idx = fullText.indexOf(h.quoteExact);
      }
      if (idx !== -1) {
        try {
          highlightRange(root, idx, idx + h.quoteExact.length, h);
        } catch (_err) {
          // Ignore range boundary errors across split inline nodes
        }
      }
    });
  }

  global.LocalReadReader = {
    describeSelection: describeSelection,
    applyPreferences: applyPreferences,
    computeScrollProgress: computeScrollProgress,
    restoreProgress: restoreProgress,
    applyHighlights: applyHighlights,
  };
})(window);
