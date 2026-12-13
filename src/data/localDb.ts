import type {
  ArticleEntity,
  ArticleTagCrossRef,
  FolderEntity,
  HighlightEntity,
  LocalLibraryState,
  ReaderPreferencesEntity,
  TagEntity,
} from '../types';
import { DEFAULT_PREFERENCES } from './localLibrary';

const IDB_NAME = 'localread.db';
const IDB_VERSION = 1;
const LEGACY_DB_KEY = 'localread_db_v1';
const LEGACY_BODIES_KEY = 'localread_bodies_v1';

interface ArticleBodyRecord {
  articleId: string;
  html: string;
  updatedAt: string;
}

export interface LibrarySnapshot {
  state: LocalLibraryState;
  bodies: Record<string, string>;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }

    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains('folders')) {
        const folders = db.createObjectStore('folders', { keyPath: 'id' });
        folders.createIndex('by_name', 'name', { unique: true });
      }

      if (!db.objectStoreNames.contains('articles')) {
        const articles = db.createObjectStore('articles', { keyPath: 'id' });
        articles.createIndex('by_url', 'url', { unique: true });
        articles.createIndex('by_folderId', 'folderId', { unique: false });
        articles.createIndex('by_savedAt', 'savedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('article_bodies')) {
        db.createObjectStore('article_bodies', { keyPath: 'articleId' });
      }

      if (!db.objectStoreNames.contains('highlights')) {
        const highlights = db.createObjectStore('highlights', { keyPath: 'id' });
        highlights.createIndex('by_articleId', 'articleId', { unique: false });
      }

      if (!db.objectStoreNames.contains('tags')) {
        const tags = db.createObjectStore('tags', { keyPath: 'id' });
        tags.createIndex('by_normalizedName', 'normalizedName', { unique: true });
      }

      if (!db.objectStoreNames.contains('article_tags')) {
        const articleTags = db.createObjectStore('article_tags', {
          keyPath: ['articleId', 'tagId'],
        });
        articleTags.createIndex('by_articleId', 'articleId', { unique: false });
        articleTags.createIndex('by_tagId', 'tagId', { unique: false });
      }

      if (!db.objectStoreNames.contains('reader_preferences')) {
        db.createObjectStore('reader_preferences', { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function createWelcomeSeed(): LibrarySnapshot {
  const now = new Date().toISOString();
  const id = 'welcome-localread-guide';
  const html = [
    '<p>Welcome to <strong>LocalRead</strong>. Every saved link, article body, highlight, folder, tag, and reading preference in this app is stored directly on your device in a local IndexedDB database (<code>localread.db</code>).</p>',
    '<p>There is no sign-in screen, no OAuth token, and no external database server. When you save a web link from the in-app button, LocalRead fetches and cleans the page and stores the readable HTML directly in your local database.</p>',
    '<p>Select any passage and click Highlight to save a local quote, switch reading themes and typography in the toolbar, organize saved links into folders and tags, or create offline notes anytime.</p>',
  ].join('\n');

  const welcomeArticle: ArticleEntity = {
    id,
    url: 'local://guide/welcome',
    title: 'Welcome to LocalRead',
    author: 'LocalRead',
    siteName: 'Local Database',
    domain: 'local',
    excerpt:
      'Every saved link, article body, highlight, folder, tag, and reading preference is stored directly in your local IndexedDB database.',
    wordCount: 99,
    readingTime: 1,
    status: 'ready',
    errorMessage: null,
    liked: false,
    archived: false,
    folderId: null,
    progressFraction: 0,
    progressPosition: 0,
    savedAt: now,
    updatedAt: now,
  };

  return {
    state: {
      folders: [],
      articles: [welcomeArticle],
      highlights: [],
      tags: [],
      articleTags: [],
      preferences: { ...DEFAULT_PREFERENCES },
    },
    bodies: { [id]: html },
  };
}

function readLegacyLocalStorage(): LibrarySnapshot | null {
  try {
    const rawDb = window.localStorage.getItem(LEGACY_DB_KEY);
    if (!rawDb) return null;
    const parsed = JSON.parse(rawDb) as Partial<LocalLibraryState>;
    if (!Array.isArray(parsed.articles) || parsed.articles.length === 0) return null;

    const rawBodies = window.localStorage.getItem(LEGACY_BODIES_KEY);
    const parsedBodies = rawBodies ? (JSON.parse(rawBodies) as Record<string, string>) : {};

    return {
      state: {
        folders: Array.isArray(parsed.folders) ? parsed.folders : [],
        articles: parsed.articles,
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        articleTags: Array.isArray(parsed.articleTags) ? parsed.articleTags : [],
        preferences: {
          ...DEFAULT_PREFERENCES,
          ...(parsed.preferences || {}),
        },
      },
      bodies: parsedBodies && typeof parsedBodies === 'object' ? parsedBodies : {},
    };
  } catch {
    return null;
  }
}

async function writeFullSnapshot(db: IDBDatabase, snapshot: LibrarySnapshot): Promise<void> {
  const tx = db.transaction(
    [
      'folders',
      'articles',
      'article_bodies',
      'highlights',
      'tags',
      'article_tags',
      'reader_preferences',
    ],
    'readwrite'
  );

  const foldersStore = tx.objectStore('folders');
  for (const folder of snapshot.state.folders) {
    foldersStore.put(folder);
  }

  const articlesStore = tx.objectStore('articles');
  for (const article of snapshot.state.articles) {
    articlesStore.put(article);
  }

  const bodiesStore = tx.objectStore('article_bodies');
  const now = new Date().toISOString();
  for (const [articleId, html] of Object.entries(snapshot.bodies)) {
    bodiesStore.put({ articleId, html, updatedAt: now } satisfies ArticleBodyRecord);
  }

  const highlightsStore = tx.objectStore('highlights');
  for (const highlight of snapshot.state.highlights) {
    highlightsStore.put(highlight);
  }

  const tagsStore = tx.objectStore('tags');
  for (const tag of snapshot.state.tags) {
    tagsStore.put(tag);
  }

  const articleTagsStore = tx.objectStore('article_tags');
  for (const ref of snapshot.state.articleTags) {
    articleTagsStore.put(ref);
  }

  tx.objectStore('reader_preferences').put({
    ...DEFAULT_PREFERENCES,
    ...snapshot.state.preferences,
    id: 1,
  });

  await transactionDone(tx);
}

export async function loadLibraryFromDb(): Promise<LibrarySnapshot> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(
      [
        'folders',
        'articles',
        'article_bodies',
        'highlights',
        'tags',
        'article_tags',
        'reader_preferences',
      ],
      'readonly'
    );

    const [folders, articles, bodyRecords, highlights, tags, articleTags, prefRecord] =
      await Promise.all([
        requestToPromise(tx.objectStore('folders').getAll() as IDBRequest<FolderEntity[]>),
        requestToPromise(tx.objectStore('articles').getAll() as IDBRequest<ArticleEntity[]>),
        requestToPromise(
          tx.objectStore('article_bodies').getAll() as IDBRequest<ArticleBodyRecord[]>
        ),
        requestToPromise(tx.objectStore('highlights').getAll() as IDBRequest<HighlightEntity[]>),
        requestToPromise(tx.objectStore('tags').getAll() as IDBRequest<TagEntity[]>),
        requestToPromise(
          tx.objectStore('article_tags').getAll() as IDBRequest<ArticleTagCrossRef[]>
        ),
        requestToPromise(
          tx.objectStore('reader_preferences').get(1) as IDBRequest<
            ReaderPreferencesEntity | undefined
          >
        ),
      ]);

    if (articles.length > 0) {
      const bodies: Record<string, string> = {};
      for (const rec of bodyRecords) {
        bodies[rec.articleId] = rec.html;
      }
      return {
        state: {
          folders: folders.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
          articles,
          highlights,
          tags: tags.sort((a, b) => a.name.localeCompare(b.name)),
          articleTags,
          preferences: {
            ...DEFAULT_PREFERENCES,
            ...(prefRecord || {}),
            id: 1,
          },
        },
        bodies,
      };
    }

    // Migrate any existing localStorage data, or seed the Welcome Guide
    const legacy = readLegacyLocalStorage();
    const initial = legacy ?? createWelcomeSeed();
    await writeFullSnapshot(db, initial);

    if (legacy) {
      try {
        window.localStorage.removeItem(LEGACY_DB_KEY);
        window.localStorage.removeItem(LEGACY_BODIES_KEY);
      } catch {
        // Ignore cleanup failure
      }
    }

    return initial;
  } catch {
    return createWelcomeSeed();
  }
}

export async function dbUpsertArticle(article: ArticleEntity, html?: string): Promise<void> {
  const db = await openDatabase();
  const stores = html !== undefined ? ['articles', 'article_bodies'] : ['articles'];
  const tx = db.transaction(stores, 'readwrite');
  tx.objectStore('articles').put(article);
  if (html !== undefined) {
    tx.objectStore('article_bodies').put({
      articleId: article.id,
      html,
      updatedAt: article.updatedAt,
    } satisfies ArticleBodyRecord);
  }
  await transactionDone(tx);
}

export async function dbDeleteArticle(articleId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(
    ['articles', 'article_bodies', 'highlights', 'article_tags'],
    'readwrite'
  );
  tx.objectStore('articles').delete(articleId);
  tx.objectStore('article_bodies').delete(articleId);

  const highlightsIndex = tx.objectStore('highlights').index('by_articleId');
  const highlightKeys = await requestToPromise(highlightsIndex.getAllKeys(articleId));
  for (const key of highlightKeys) {
    tx.objectStore('highlights').delete(key);
  }

  const tagsIndex = tx.objectStore('article_tags').index('by_articleId');
  const tagKeys = await requestToPromise(tagsIndex.getAllKeys(articleId));
  for (const key of tagKeys) {
    tx.objectStore('article_tags').delete(key);
  }

  await transactionDone(tx);
}

export async function dbUpsertHighlight(highlight: HighlightEntity): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('highlights', 'readwrite');
  tx.objectStore('highlights').put(highlight);
  await transactionDone(tx);
}

export async function dbDeleteHighlight(highlightId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('highlights', 'readwrite');
  tx.objectStore('highlights').delete(highlightId);
  await transactionDone(tx);
}

export async function dbUpsertFolder(folder: FolderEntity): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('folders', 'readwrite');
  tx.objectStore('folders').put(folder);
  await transactionDone(tx);
}

export async function dbDeleteFolder(folderId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(['folders', 'articles'], 'readwrite');
  tx.objectStore('folders').delete(folderId);

  const articlesStore = tx.objectStore('articles');
  const folderArticles = await requestToPromise(
    articlesStore.index('by_folderId').getAll(folderId) as IDBRequest<ArticleEntity[]>
  );
  const now = new Date().toISOString();
  for (const article of folderArticles) {
    articlesStore.put({ ...article, folderId: null, updatedAt: now });
  }

  await transactionDone(tx);
}

export async function dbAttachTag(articleId: string, tag: TagEntity): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(['tags', 'article_tags'], 'readwrite');
  tx.objectStore('tags').put(tag);
  tx.objectStore('article_tags').put({ articleId, tagId: tag.id } satisfies ArticleTagCrossRef);
  await transactionDone(tx);
}

export async function dbDetachTag(articleId: string, tagId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('article_tags', 'readwrite');
  tx.objectStore('article_tags').delete([articleId, tagId]);
  await transactionDone(tx);
}

export async function dbSavePreferences(prefs: ReaderPreferencesEntity): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('reader_preferences', 'readwrite');
  tx.objectStore('reader_preferences').put({ ...prefs, id: 1 });
  await transactionDone(tx);
}
