import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { SlidersHorizontal, Tag as TagIcon, X } from 'lucide-react';
import { escapeHtml } from '../data/localLibrary';
import type {
  ArticleEntity,
  FolderEntity,
  HighlightColor,
  HighlightEntity,
  ReaderFont,
  ReaderPreferencesEntity,
  ReaderTheme,
  SelectionDescriptorPayload,
  TagEntity,
} from '../types';

interface ReaderPaneProps {
  article: ArticleEntity | null;
  bodyHtml: string;
  highlights: HighlightEntity[];
  folders: FolderEntity[];
  articleTags: TagEntity[];
  preferences: ReaderPreferencesEntity;
  onToggleLike: (article: ArticleEntity) => void;
  onToggleArchive: (article: ArticleEntity) => void;
  onDelete: (articleId: string) => void;
  onRetryExtract: (article: ArticleEntity) => void;
  onMoveToFolder: (articleId: string, folderId: string | null) => void;
  onAddTag: (articleId: string, rawTagName: string) => void;
  onRemoveTag: (articleId: string, tagId: string) => void;
  onUpdatePreferences: (prefs: ReaderPreferencesEntity) => void;
  onProgress: (articleId: string, fraction: number, position: number) => void;
  onSelection: (
    articleId: string,
    payload: SelectionDescriptorPayload,
    color: HighlightColor
  ) => void;
  onBack?: () => void;
}

const THEMES: ReaderTheme[] = ['light', 'sepia', 'dark', 'black'];
const FONTS: Array<{ id: ReaderFont; label: string }> = [
  { id: 'literata', label: 'Literata' },
  { id: 'georgia', label: 'Georgia' },
  { id: 'charter', label: 'Charter' },
  { id: 'system', label: 'System' },
  { id: 'helvetica', label: 'Helvetica' },
  { id: 'atkinson', label: 'Atkinson' },
];
const HIGHLIGHT_COLORS: Array<{ id: HighlightColor; swatch: string; label: string }> = [
  { id: 'yellow', swatch: '#ffde4a', label: 'Yellow' },
  { id: 'green', swatch: '#bbf7d0', label: 'Green' },
  { id: 'blue', swatch: '#bfdbfe', label: 'Blue' },
  { id: 'pink', swatch: '#fbcfe8', label: 'Pink' },
  { id: 'purple', swatch: '#e9d5ff', label: 'Purple' },
];

export function ReaderPane({
  article,
  bodyHtml,
  highlights,
  folders,
  articleTags,
  preferences,
  onToggleLike,
  onToggleArchive,
  onDelete,
  onRetryExtract,
  onMoveToFolder,
  onAddTag,
  onRemoveTag,
  onUpdatePreferences,
  onProgress,
  onSelection,
  onBack,
}: ReaderPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('yellow');
  const [showAppearance, setShowAppearance] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [showTagBar, setShowTagBar] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const iframeReadyRef = useRef(false);

  const highlightColorRef = useRef<HighlightColor>(highlightColor);
  highlightColorRef.current = highlightColor;

  const articleIdRef = useRef<string | null>(article?.id ?? null);
  articleIdRef.current = article?.id ?? null;

  const highlightsRef = useRef<HighlightEntity[]>(highlights);
  highlightsRef.current = highlights;

  const progressRef = useRef<number>(article?.progressFraction ?? 0);
  progressRef.current = article?.progressFraction ?? 0;

  const sanitizedBody = useMemo(() => {
    return DOMPurify.sanitize(bodyHtml, {
      USE_PROFILES: { html: true },
      ADD_TAGS: ['article', 'section', 'figure', 'figcaption', 'mark'],
      ADD_ATTR: ['data-formula', 'target', 'rel'],
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    });
  }, [bodyHtml]);

  const srcDoc = useMemo(() => {
    if (!article) return '';
    const safeTheme = THEMES.includes(preferences.theme) ? preferences.theme : 'light';
    const safeFont = FONTS.some((f) => f.id === preferences.font) ? preferences.font : 'literata';
    const safeFontSize = Math.min(7, Math.max(1, preferences.fontSize || 4));
    const safeWidth = Math.min(3, Math.max(1, preferences.width || 2));
    const origin = window.location.origin;

    const bylineParts = [
      article.author ? escapeHtml(article.author) : null,
      article.siteName ? escapeHtml(article.siteName) : null,
      `${article.readingTime} min read`,
    ].filter(Boolean);

    const bylineHtml =
      bylineParts.length > 0
        ? `<p style="color: var(--muted); font-size: 0.85em; margin-top: -0.5em; margin-bottom: 1.5em;">${bylineParts.join(' · ')}</p>`
        : '';

    return `<!doctype html>
<html lang="en" data-theme="${safeTheme}" data-font="${safeFont}" data-font-size="${safeFontSize}" data-width="${safeWidth}" data-justify="${preferences.justify ? 'true' : 'false'}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="${origin}/reader/reader.css" />
  </head>
  <body>
    <article id="localread-article">
      <h1>${escapeHtml(article.title)}</h1>
      ${bylineHtml}
      ${sanitizedBody}
    </article>
    <script src="${origin}/reader/reader.js"></script>
    <script src="${origin}/reader/web-bridge.js"></script>
  </body>
</html>`;
    // Deliberately recreate srcDoc when article or sanitized body changes;
    // theme/font/width/justify are updated live via postMessage below to preserve scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article?.id, article?.title, article?.author, article?.siteName, article?.readingTime, sanitizedBody]);

  // Listen for iframe bridge messages
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || data.source !== 'localread-reader') return;

      const currentArticleId = articleIdRef.current;
      if (!currentArticleId) return;

      if (data.type === 'ready') {
        iframeReadyRef.current = true;
        const target = iframeRef.current.contentWindow;
        if (target) {
          target.postMessage(
            { source: 'localread-host', type: 'applyHighlights', payload: highlightsRef.current },
            '*'
          );
          if (progressRef.current > 0) {
            target.postMessage(
              {
                source: 'localread-host',
                type: 'restoreProgress',
                payload: { fraction: progressRef.current },
              },
              '*'
            );
          }
        }
      } else if (data.type === 'progress' && data.payload) {
        const fraction = Number(data.payload.fraction);
        const position = Number(data.payload.position);
        if (!Number.isNaN(fraction) && !Number.isNaN(position)) {
          onProgress(currentArticleId, fraction, position);
        }
      } else if (data.type === 'selection' && data.payload?.quote?.exact) {
        onSelection(currentArticleId, data.payload, highlightColorRef.current);
        setNotice('Highlight saved');
      } else if (data.type === 'selectionEmpty') {
        setNotice('Select text in the article first, then click Highlight');
      }
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onProgress, onSelection]);

  // Sync preferences live without reloading iframe
  useEffect(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target || !iframeReadyRef.current) return;
    target.postMessage(
      { source: 'localread-host', type: 'applyPreferences', payload: preferences },
      '*'
    );
  }, [preferences]);

  // Sync highlights live without reloading iframe
  useEffect(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target || !iframeReadyRef.current) return;
    target.postMessage(
      { source: 'localread-host', type: 'applyHighlights', payload: highlights },
      '*'
    );
  }, [highlights]);

  // Reset ready flag when article changes
  useEffect(() => {
    iframeReadyRef.current = false;
  }, [article?.id, sanitizedBody]);

  // Auto-dismiss transient feedback notice
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!article) {
    return (
      <main className="flex h-full w-full items-start bg-white p-6 text-sm text-zinc-500">
        Select an article or note to read offline.
      </main>
    );
  }

  const handleCycleTheme = () => {
    const idx = THEMES.indexOf(preferences.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    onUpdatePreferences({ ...preferences, theme: next });
  };

  const handleCaptureSelection = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { source: 'localread-host', type: 'captureSelection' },
      '*'
    );
  };

  const handleAddTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagInput.trim()) return;
    onAddTag(article.id, tagInput);
    setTagInput('');
  };

  return (
    <main className="relative flex h-full w-full flex-col bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Back
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleLike(article)}
          className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            article.liked
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
          }`}
        >
          {article.liked ? 'Liked' : 'Like'}
        </button>

        <button
          type="button"
          onClick={() => onToggleArchive(article)}
          className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
        >
          {article.archived ? 'Unarchive' : 'Archive'}
        </button>

        <div className="flex items-center overflow-hidden rounded-md border border-zinc-300">
          <button
            type="button"
            onClick={handleCaptureSelection}
            className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Highlight
          </button>
          <div className="flex items-center gap-1 border-l border-zinc-200 px-1.5 py-1">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={`${c.label} highlight`}
                aria-label={`Select ${c.label} highlight color`}
                onClick={() => setHighlightColor(c.id)}
                style={{ backgroundColor: c.swatch }}
                className={`h-3.5 w-3.5 rounded-full transition-transform ${
                  highlightColor === c.id ? 'scale-110 ring-2 ring-zinc-700 ring-offset-1' : ''
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCycleTheme}
          className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Theme: {preferences.theme}
        </button>

        <button
          type="button"
          onClick={() => setShowAppearance((prev) => !prev)}
          title="Reader typography"
          className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
            showAppearance
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Aa
        </button>

        {folders.length > 0 && (
          <select
            aria-label="Assign folder"
            value={article.folderId || ''}
            onChange={(e) => onMoveToFolder(article.id, e.target.value || null)}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs text-zinc-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">No folder</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setShowTagBar((prev) => !prev)}
          className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium ${
            showTagBar || articleTags.length > 0
              ? 'border-zinc-300 text-zinc-800 hover:bg-zinc-100'
              : 'border-zinc-300 text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <TagIcon className="h-3.5 w-3.5" />
          Tags{articleTags.length > 0 ? ` (${articleTags.length})` : ''}
        </button>

        {article.status === 'failed' && article.url.startsWith('http') && (
          <button
            type="button"
            onClick={() => onRetryExtract(article)}
            className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            Retry fetch
          </button>
        )}

        <button
          type="button"
          onClick={() => onDelete(article.id)}
          className="ml-auto rounded-md px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
        >
          Delete
        </button>
      </header>

      {showAppearance && (
        <div className="flex flex-wrap items-center gap-4 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs text-zinc-700">
          <label className="flex items-center gap-1.5">
            <span className="font-medium">Font</span>
            <select
              value={preferences.font}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, font: e.target.value as ReaderFont })
              }
              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
            >
              {FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium">Size ({preferences.fontSize})</span>
            <input
              type="range"
              min={1}
              max={7}
              value={preferences.fontSize}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, fontSize: Number(e.target.value) })
              }
              className="w-20 accent-indigo-600"
            />
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium">Width</span>
            <select
              value={preferences.width}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, width: Number(e.target.value) })
              }
              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
            >
              <option value={1}>Narrow</option>
              <option value={2}>Medium</option>
              <option value={3}>Wide</option>
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={preferences.justify}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, justify: e.target.checked })
              }
              className="accent-indigo-600"
            />
            <span>Justify</span>
          </label>
        </div>
      )}

      {showTagBar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-xs">
          {articleTags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-indigo-700"
            >
              #{tag.name}
              <button
                type="button"
                aria-label={`Remove tag ${tag.name}`}
                onClick={() => onRemoveTag(article.id, tag.id)}
                className="hover:text-indigo-950"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <form onSubmit={handleAddTagSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Add tag..."
              className="h-7 w-32 rounded border border-zinc-300 bg-white px-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="h-7 rounded border border-zinc-300 bg-white px-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
            >
              Add
            </button>
          </form>
        </div>
      )}

      {article.status === 'failed' && article.errorMessage && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Extraction failed: {article.errorMessage}
        </div>
      )}

      {notice && (
        <div className="pointer-events-none absolute bottom-4 right-4 z-10 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white shadow-md">
          {notice}
        </div>
      )}

      <iframe
        ref={iframeRef}
        title={article.title}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        className="w-full flex-1 border-0"
      />
    </main>
  );
}
