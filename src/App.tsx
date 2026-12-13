import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  buildNotesList,
  computeLibraryCounts,
  createFolderEntity,
  createHighlightEntity,
  createLocalNoteArticle,
  createTagEntity,
  escapeHtml,
  fetchExtractedArticle,
  filterArticles,
  normalizeUrlClient,
} from './data/localLibrary';
import {
  dbAttachTag,
  dbDeleteArticle,
  dbDeleteFolder,
  dbDeleteHighlight,
  dbDetachTag,
  dbSavePreferences,
  dbUpsertArticle,
  dbUpsertFolder,
  dbUpsertHighlight,
  loadLibraryFromDb,
} from './data/localDb';
import { SectionsPane } from './components/SectionsPane';
import { ArticleListPane } from './components/ArticleListPane';
import { NotesListPane } from './components/NotesListPane';
import { ReaderPane } from './components/ReaderPane';
import { AddLocalContentDialog, CreateFolderDialog } from './components/Dialogs';
import type {
  ArticleEntity,
  HighlightColor,
  LibrarySection,
  LocalLibraryState,
  ReaderPreferencesEntity,
  SelectionDescriptorPayload,
} from './types';

const EMPTY_LIBRARY_STATE: LocalLibraryState = {
  folders: [],
  articles: [],
  highlights: [],
  tags: [],
  articleTags: [],
  preferences: { ...DEFAULT_PREFERENCES },
};

function useIsExpanded(): boolean {
  const [expanded, setExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 840 : true
  );

  useEffect(() => {
    const media = window.matchMedia('(min-width: 840px)');
    const onChange = () => setExpanded(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return expanded;
}

export default function App() {
  const isExpanded = useIsExpanded();
  const [library, setLibrary] = useState<LocalLibraryState>(EMPTY_LIBRARY_STATE);
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [dbLoaded, setDbLoaded] = useState(false);

  const [section, setSection] = useState<LibrarySection>('unread');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [windowLimit, setWindowLimit] = useState(60);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showFolderDialog, setShowFolderDialog] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);

  const libraryRef = useRef(library);
  libraryRef.current = library;

  // Load initial snapshot from IndexedDB (localread.db)
  useEffect(() => {
    let cancelled = false;
    loadLibraryFromDb().then((snapshot) => {
      if (cancelled) return;
      setLibrary(snapshot.state);
      setBodies(snapshot.bodies);
      setDbLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => computeLibraryCounts(library), [library]);

  const filteredArticles = useMemo(
    () => filterArticles(library.articles, section, activeFolderId, search, windowLimit),
    [library.articles, section, activeFolderId, search, windowLimit]
  );

  const notes = useMemo(() => buildNotesList(library, 100), [library]);

  const selectedArticle = useMemo(
    () => library.articles.find((a) => a.id === selectedArticleId) ?? null,
    [library.articles, selectedArticleId]
  );

  const selectedArticleBody = useMemo(() => {
    if (!selectedArticle) return '';
    return bodies[selectedArticle.id] ?? '<p>No local article HTML found.</p>';
  }, [selectedArticle, bodies]);

  const selectedHighlights = useMemo(
    () =>
      selectedArticle
        ? library.highlights
            .filter((h) => h.articleId === selectedArticle.id)
            .sort((a, b) => a.startOffset - b.startOffset || a.createdAt.localeCompare(b.createdAt))
        : [],
    [library.highlights, selectedArticle]
  );

  const selectedArticleTags = useMemo(() => {
    if (!selectedArticle) return [];
    const tagIds = new Set(
      library.articleTags
        .filter((ref) => ref.articleId === selectedArticle.id)
        .map((ref) => ref.tagId)
    );
    return library.tags.filter((t) => tagIds.has(t.id));
  }, [library.articleTags, library.tags, selectedArticle]);

  const handleSaveUrl = useCallback(
    async (rawUrl: string, fallbackTitle?: string, folderId?: string | null) => {
      const cleanUrl = normalizeUrlClient(rawUrl);
      const existing = libraryRef.current.articles.find((a) => a.url === cleanUrl);
      if (existing && existing.status === 'ready') {
        if (folderId !== undefined && existing.folderId !== folderId) {
          const updated: ArticleEntity = {
            ...existing,
            folderId,
            updatedAt: new Date().toISOString(),
          };
          setLibrary((prev) => ({
            ...prev,
            articles: prev.articles.map((a) => (a.id === existing.id ? updated : a)),
          }));
          void dbUpsertArticle(updated);
        }
        setSelectedArticleId(existing.id);
        return;
      }

      const now = new Date().toISOString();
      const id =
        existing?.id ??
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `lr-${Date.now()}`);

      const pending: ArticleEntity = {
        id,
        url: cleanUrl,
        title: fallbackTitle?.trim() || existing?.title || cleanUrl,
        author: existing?.author ?? null,
        siteName: existing?.siteName ?? null,
        domain: existing?.domain ?? new URL(cleanUrl).hostname,
        excerpt: existing?.excerpt ?? null,
        wordCount: existing?.wordCount ?? 0,
        readingTime: existing?.readingTime ?? 1,
        status: 'pending',
        errorMessage: null,
        liked: existing?.liked ?? false,
        archived: existing?.archived ?? false,
        folderId: folderId !== undefined ? folderId : (existing?.folderId ?? null),
        progressFraction: existing?.progressFraction ?? 0,
        progressPosition: existing?.progressPosition ?? 0,
        savedAt: existing?.savedAt ?? now,
        updatedAt: now,
      };

      const pendingHtml = `<p>Fetching and saving <a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanUrl)}</a> to your local database...</p>`;

      setLibrary((prev) => ({
        ...prev,
        articles: [pending, ...prev.articles.filter((a) => a.id !== id)],
      }));
      setBodies((prev) => ({ ...prev, [id]: pendingHtml }));
      setSelectedArticleId(id);
      await dbUpsertArticle(pending, pendingHtml);

      try {
        const extracted = await fetchExtractedArticle(cleanUrl);
        const ready: ArticleEntity = {
          ...pending,
          url: extracted.normalizedUrl,
          title: extracted.title,
          author: extracted.author,
          siteName: extracted.siteName,
          domain: extracted.domain,
          excerpt: extracted.excerpt,
          wordCount: extracted.wordCount,
          readingTime: extracted.readingTimeMinutes,
          status: 'ready',
          errorMessage: null,
          updatedAt: new Date().toISOString(),
        };
        setLibrary((prev) => ({
          ...prev,
          articles: prev.articles.map((a) => (a.id === id ? ready : a)),
        }));
        setBodies((prev) => ({ ...prev, [id]: extracted.sanitizedHtml }));
        await dbUpsertArticle(ready, extracted.sanitizedHtml);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Could not fetch page';
        const fallbackHtml = `<p>Saved link: <a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanUrl)}</a></p><p>Could not extract article text automatically (${escapeHtml(errorMessage)}). Use <strong>Retry fetch</strong> above to try again.</p>`;
        const failed: ArticleEntity = {
          ...pending,
          status: 'failed',
          errorMessage,
          updatedAt: new Date().toISOString(),
        };
        setLibrary((prev) => ({
          ...prev,
          articles: prev.articles.map((a) => (a.id === id ? failed : a)),
        }));
        setBodies((prev) => ({ ...prev, [id]: fallbackHtml }));
        await dbUpsertArticle(failed, fallbackHtml);
      }
    },
    []
  );

  const handleSaveNote = useCallback(
    (title: string, body: string, folderId?: string | null) => {
      const { article, html } = createLocalNoteArticle(title, body);
      const savedArticle: ArticleEntity =
        folderId !== undefined ? { ...article, folderId } : article;
      setLibrary((prev) => ({
        ...prev,
        articles: [savedArticle, ...prev.articles],
      }));
      setBodies((prev) => ({ ...prev, [savedArticle.id]: html }));
      setSelectedArticleId(savedArticle.id);
      void dbUpsertArticle(savedArticle, html);
    },
    []
  );

  // Support URL share query parameters (?shareUrl=... or ?shareText=...&subject=...)
  useEffect(() => {
    if (!dbLoaded) return;
    const params = new URLSearchParams(window.location.search);
    const shareUrl = params.get('shareUrl');
    const shareText = params.get('shareText');
    const subject = params.get('subject') || undefined;

    if (shareUrl) {
      window.history.replaceState({}, '', window.location.pathname);
      void handleSaveUrl(shareUrl, subject).catch(() => {});
    } else if (shareText) {
      window.history.replaceState({}, '', window.location.pathname);
      const match = shareText.match(/https?:\/\/\S+/);
      if (match) {
        void handleSaveUrl(match[0], subject).catch(() => {});
      } else {
        handleSaveNote(subject || 'Shared Note', shareText);
      }
    }
  }, [dbLoaded, handleSaveUrl, handleSaveNote]);

  const handleToggleLike = useCallback((article: ArticleEntity) => {
    const updated: ArticleEntity = {
      ...article,
      liked: !article.liked,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({
      ...prev,
      articles: prev.articles.map((a) => (a.id === article.id ? updated : a)),
    }));
    void dbUpsertArticle(updated);
  }, []);

  const handleToggleArchive = useCallback((article: ArticleEntity) => {
    const updated: ArticleEntity = {
      ...article,
      archived: !article.archived,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({
      ...prev,
      articles: prev.articles.map((a) => (a.id === article.id ? updated : a)),
    }));
    void dbUpsertArticle(updated);
  }, []);

  const handleDeleteArticle = useCallback((articleId: string) => {
    setLibrary((prev) => ({
      ...prev,
      articles: prev.articles.filter((a) => a.id !== articleId),
      highlights: prev.highlights.filter((h) => h.articleId !== articleId),
      articleTags: prev.articleTags.filter((ref) => ref.articleId !== articleId),
    }));
    setBodies((prev) => {
      const next = { ...prev };
      delete next[articleId];
      return next;
    });
    setSelectedArticleId((curr) => (curr === articleId ? null : curr));
    void dbDeleteArticle(articleId);
  }, []);

  const handleMoveToFolder = useCallback((articleId: string, folderId: string | null) => {
    const existing = libraryRef.current.articles.find((a) => a.id === articleId);
    if (!existing) return;
    const updated: ArticleEntity = {
      ...existing,
      folderId,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({
      ...prev,
      articles: prev.articles.map((a) => (a.id === articleId ? updated : a)),
    }));
    void dbUpsertArticle(updated);
  }, []);

  const handleUpdateProgress = useCallback(
    (articleId: string, fraction: number, position: number) => {
      const existing = libraryRef.current.articles.find((a) => a.id === articleId);
      if (!existing) return;
      const clampedFraction = Math.min(1, Math.max(0, fraction));
      const clampedPosition = Math.max(0, Math.round(position));
      const updated: ArticleEntity = {
        ...existing,
        progressFraction: clampedFraction,
        progressPosition: clampedPosition,
      };
      setLibrary((prev) => ({
        ...prev,
        articles: prev.articles.map((a) => (a.id === articleId ? updated : a)),
      }));
      void dbUpsertArticle(updated);
    },
    []
  );

  const handleAddHighlight = useCallback(
    (articleId: string, payload: SelectionDescriptorPayload, color: HighlightColor) => {
      const highlight = createHighlightEntity({
        articleId,
        quoteExact: payload.quote.exact,
        quotePrefix: payload.quote.prefix,
        quoteSuffix: payload.quote.suffix,
        startOffset: payload.position.start,
        endOffset: payload.position.end,
        color,
      });
      setLibrary((prev) => ({
        ...prev,
        highlights: [...prev.highlights, highlight],
      }));
      void dbUpsertHighlight(highlight);
    },
    []
  );

  const handleDeleteHighlight = useCallback((highlightId: string) => {
    setLibrary((prev) => ({
      ...prev,
      highlights: prev.highlights.filter((h) => h.id !== highlightId),
    }));
    void dbDeleteHighlight(highlightId);
  }, []);

  const handleCreateFolder = useCallback((name: string) => {
    const folder = createFolderEntity(name, libraryRef.current.folders);
    const exists = libraryRef.current.folders.some((f) => f.id === folder.id);
    if (exists) return;
    setLibrary((prev) => ({
      ...prev,
      folders: [...prev.folders, folder],
    }));
    void dbUpsertFolder(folder);
  }, []);

  const handleDeleteFolder = useCallback((folderId: string) => {
    setLibrary((prev) => ({
      ...prev,
      folders: prev.folders.filter((f) => f.id !== folderId),
      articles: prev.articles.map((a) =>
        a.folderId === folderId ? { ...a, folderId: null } : a
      ),
    }));
    setActiveFolderId((curr) => (curr === folderId ? null : curr));
    void dbDeleteFolder(folderId);
  }, []);

  const handleAddTag = useCallback((articleId: string, rawTagName: string) => {
    const candidate = createTagEntity(rawTagName);
    if (!candidate) return;
    const existingTag = libraryRef.current.tags.find(
      (t) => t.normalizedName === candidate.normalizedName
    );
    const tag = existingTag ?? candidate;
    const alreadyAttached = libraryRef.current.articleTags.some(
      (ref) => ref.articleId === articleId && ref.tagId === tag.id
    );
    setLibrary((prev) => ({
      ...prev,
      tags: existingTag ? prev.tags : [...prev.tags, tag],
      articleTags: alreadyAttached
        ? prev.articleTags
        : [...prev.articleTags, { articleId, tagId: tag.id }],
    }));
    void dbAttachTag(articleId, tag);
  }, []);

  const handleRemoveTag = useCallback((articleId: string, tagId: string) => {
    setLibrary((prev) => ({
      ...prev,
      articleTags: prev.articleTags.filter(
        (ref) => !(ref.articleId === articleId && ref.tagId === tagId)
      ),
    }));
    void dbDetachTag(articleId, tagId);
  }, []);

  const handleUpdatePreferences = useCallback((prefs: ReaderPreferencesEntity) => {
    const normalized = { ...prefs, id: 1 };
    setLibrary((prev) => ({
      ...prev,
      preferences: normalized,
    }));
    void dbSavePreferences(normalized);
  }, []);

  const handleRetryExtract = useCallback(
    (article: ArticleEntity) => {
      void handleSaveUrl(article.url, article.title, article.folderId);
    },
    [handleSaveUrl]
  );

  const sectionsElement = (
    <SectionsPane
      activeSection={section}
      activeFolderId={activeFolderId}
      counts={counts}
      folders={library.folders}
      onSelectSection={(nextSection) => {
        setSection(nextSection);
        setActiveFolderId(null);
        setShowMobileDrawer(false);
      }}
      onSelectFolder={(folderId) => {
        setSection('all');
        setActiveFolderId(folderId);
        setShowMobileDrawer(false);
      }}
      onDeleteFolder={handleDeleteFolder}
      onAddClick={() => {
        setShowMobileDrawer(false);
        setShowAddDialog(true);
      }}
      onNewFolderClick={() => {
        setShowMobileDrawer(false);
        setShowFolderDialog(true);
      }}
    />
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white text-zinc-900">
      {isExpanded ? (
        <>
          <div className="h-full w-[236px] shrink-0 border-r border-zinc-200">
            {sectionsElement}
          </div>
          <div className="h-full w-[360px] shrink-0 border-r border-zinc-200">
            {section === 'notes' ? (
              <NotesListPane
                notes={notes}
                onOpenArticle={(articleId) => setSelectedArticleId(articleId)}
                onDeleteNote={handleDeleteHighlight}
              />
            ) : (
              <ArticleListPane
                articles={filteredArticles}
                folders={library.folders}
                selectedArticleId={selectedArticleId}
                search={search}
                onSearchChange={setSearch}
                onSelectArticle={(article) => setSelectedArticleId(article.id)}
                onLoadMore={() => setWindowLimit((prev) => prev + 60)}
                onAddClick={() => setShowAddDialog(true)}
              />
            )}
          </div>
          <div className="h-full min-w-0 flex-1">
            <ReaderPane
              article={selectedArticle}
              bodyHtml={selectedArticleBody}
              highlights={selectedHighlights}
              folders={library.folders}
              articleTags={selectedArticleTags}
              preferences={library.preferences}
              onToggleLike={handleToggleLike}
              onToggleArchive={handleToggleArchive}
              onDelete={handleDeleteArticle}
              onRetryExtract={handleRetryExtract}
              onMoveToFolder={handleMoveToFolder}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
              onUpdatePreferences={handleUpdatePreferences}
              onProgress={handleUpdateProgress}
              onSelection={handleAddHighlight}
            />
          </div>
        </>
      ) : selectedArticle ? (
        <div className="h-full w-full">
          <ReaderPane
            article={selectedArticle}
            bodyHtml={selectedArticleBody}
            highlights={selectedHighlights}
            folders={library.folders}
            articleTags={selectedArticleTags}
            preferences={library.preferences}
            onToggleLike={handleToggleLike}
            onToggleArchive={handleToggleArchive}
            onDelete={handleDeleteArticle}
            onRetryExtract={handleRetryExtract}
            onMoveToFolder={handleMoveToFolder}
            onAddTag={handleAddTag}
            onRemoveTag={handleRemoveTag}
            onUpdatePreferences={handleUpdatePreferences}
            onProgress={handleUpdateProgress}
            onSelection={handleAddHighlight}
            onBack={() => setSelectedArticleId(null)}
          />
        </div>
      ) : (
        <div className="h-full w-full">
          {section === 'notes' ? (
            <NotesListPane
              notes={notes}
              onOpenArticle={(articleId) => setSelectedArticleId(articleId)}
              onDeleteNote={handleDeleteHighlight}
              onOpenMenu={() => setShowMobileDrawer(true)}
            />
          ) : (
            <ArticleListPane
              articles={filteredArticles}
              folders={library.folders}
              selectedArticleId={selectedArticleId}
              search={search}
              onSearchChange={setSearch}
              onSelectArticle={(article) => setSelectedArticleId(article.id)}
              onLoadMore={() => setWindowLimit((prev) => prev + 60)}
              onAddClick={() => setShowAddDialog(true)}
              onOpenMenu={() => setShowMobileDrawer(true)}
            />
          )}
        </div>
      )}

      {!isExpanded && showMobileDrawer && (
        <div className="fixed inset-0 z-40 flex bg-black/40">
          <div className="h-full w-64 bg-white shadow-xl">{sectionsElement}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1"
            onClick={() => setShowMobileDrawer(false)}
          />
        </div>
      )}

      {showAddDialog && (
        <AddLocalContentDialog
          folders={library.folders}
          defaultFolderId={activeFolderId}
          onDismiss={() => setShowAddDialog(false)}
          onSaveUrl={handleSaveUrl}
          onSaveNote={handleSaveNote}
        />
      )}

      {showFolderDialog && (
        <CreateFolderDialog
          onDismiss={() => setShowFolderDialog(false)}
          onCreate={handleCreateFolder}
        />
      )}
    </div>
  );
}
