import type {
  ArticleEntity,
  FolderEntity,
  HighlightColor,
  HighlightEntity,
  LibraryCounts,
  LibrarySection,
  LocalLibraryState,
  NoteWithArticleTitle,
  ReaderPreferencesEntity,
  TagEntity,
} from '../types';

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref']);

export const DEFAULT_PREFERENCES: ReaderPreferencesEntity = {
  id: 1,
  theme: 'light',
  autoDark: true,
  condensed: false,
  thumbnails: true,
  font: 'literata',
  fontSize: 4,
  width: 2,
  justify: false,
};

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeUrlClient(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Enter a valid URL');
  }
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Enter a valid http:// or https:// URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must start with http:// or https://');
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    throw new Error('Enter a valid web address (e.g. https://example.com)');
  }
  parsed.hash = '';
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (key.startsWith('utm_') || TRACKING_PARAMS.has(key)) {
      parsed.searchParams.delete(key);
    }
  }
  return parsed.toString();
}

export function computeLibraryCounts(state: LocalLibraryState): LibraryCounts {
  let unread = 0;
  let liked = 0;
  let archived = 0;
  for (const article of state.articles) {
    if (!article.archived) unread += 1;
    if (article.liked) liked += 1;
    if (article.archived) archived += 1;
  }
  return {
    unread,
    liked,
    archived,
    highlights: state.highlights.length,
  };
}

export function filterArticles(
  articles: ArticleEntity[],
  section: LibrarySection,
  folderId: string | null,
  search: string,
  limit: number
): ArticleEntity[] {
  const effectiveSection = section === 'notes' ? 'all' : section;
  const query = search.trim().toLowerCase();

  return articles
    .filter((article) => {
      if (effectiveSection === 'unread' && article.archived) return false;
      if (effectiveSection === 'liked' && !article.liked) return false;
      if (effectiveSection === 'archived' && !article.archived) return false;
      if (folderId && article.folderId !== folderId) return false;
      if (query) {
        const haystacks = [
          article.title,
          article.author || '',
          article.domain || '',
          article.excerpt || '',
        ];
        return haystacks.some((h) => h.toLowerCase().includes(query));
      }
      return true;
    })
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, limit);
}

export function buildNotesList(state: LocalLibraryState, limit = 100): NoteWithArticleTitle[] {
  const articleMap = new Map(state.articles.map((a) => [a.id, a]));
  return state.highlights
    .map((h) => {
      const article = articleMap.get(h.articleId);
      if (!article) return null;
      return {
        highlightId: h.id,
        articleId: h.articleId,
        articleTitle: article.title,
        quoteExact: h.quoteExact,
        comment: h.comment,
        color: h.color,
        updatedAt: h.updatedAt,
      };
    })
    .filter((item): item is NoteWithArticleTitle => item !== null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}

export function createLocalNoteArticle(
  title: string,
  plainTextBody: string
): { article: ArticleEntity; html: string } {
  const now = new Date().toISOString();
  const id = generateId();
  const paragraphs = plainTextBody
    .trim()
    .split(/\n\s*\n/)
    .filter((p) => p.trim().length > 0)
    .map((p) => `<p>${escapeHtml(p.trim())}</p>`)
    .join('\n');

  const html = paragraphs || '<p></p>';
  const words = plainTextBody
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const article: ArticleEntity = {
    id,
    url: `local://note/${id}`,
    title: title.trim() || 'Untitled Note',
    author: null,
    siteName: 'LocalRead',
    domain: 'local',
    excerpt: plainTextBody.trim().slice(0, 220) || null,
    wordCount: words,
    readingTime: Math.max(1, Math.floor((words + 224) / 225)),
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

  return { article, html };
}

export function createFolderEntity(name: string, existingFolders: FolderEntity[]): FolderEntity {
  const cleaned = name.trim();
  if (!cleaned) {
    throw new Error('Folder name cannot be blank');
  }
  const duplicate = existingFolders.find(
    (f) => f.name.toLowerCase() === cleaned.toLowerCase()
  );
  if (duplicate) {
    return duplicate;
  }
  return {
    id: generateId(),
    name: cleaned,
    position: existingFolders.length,
    createdAt: new Date().toISOString(),
  };
}

export function createHighlightEntity(params: {
  articleId: string;
  quoteExact: string;
  quotePrefix: string;
  quoteSuffix: string;
  startOffset: number;
  endOffset: number;
  color?: HighlightColor;
  comment?: string | null;
}): HighlightEntity {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    articleId: params.articleId,
    quoteExact: params.quoteExact,
    quotePrefix: params.quotePrefix,
    quoteSuffix: params.quoteSuffix,
    startOffset: params.startOffset,
    endOffset: params.endOffset,
    color: params.color || 'yellow',
    comment: params.comment?.trim() ? params.comment.trim() : null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createTagEntity(rawTagName: string): TagEntity | null {
  const cleaned = rawTagName.trim().replace(/^#+/, '').trim();
  if (!cleaned) return null;
  return {
    id: generateId(),
    name: cleaned,
    normalizedName: cleaned.toLowerCase(),
    createdAt: new Date().toISOString(),
  };
}

export interface ExtractApiResult {
  normalizedUrl: string;
  title: string;
  author: string | null;
  siteName: string | null;
  domain: string;
  excerpt: string | null;
  sanitizedHtml: string;
  wordCount: number;
  readingTimeMinutes: number;
}

export async function fetchExtractedArticle(url: string): Promise<ExtractApiResult> {
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = (await res.json()) as ExtractApiResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Server returned HTTP ${res.status}`);
  }
  return data;
}
