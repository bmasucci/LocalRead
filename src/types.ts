export type ReaderTheme = 'light' | 'sepia' | 'dark' | 'black';
export type ReaderFont = 'literata' | 'georgia' | 'charter' | 'system' | 'helvetica' | 'atkinson';
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple';
export type ArticleStatus = 'pending' | 'ready' | 'failed';
export type LibrarySection = 'unread' | 'liked' | 'archived' | 'notes' | 'all';

export interface FolderEntity {
  id: string;
  name: string;
  position: number;
  createdAt: string;
}

export interface ArticleEntity {
  id: string;
  url: string;
  title: string;
  author: string | null;
  siteName: string | null;
  domain: string | null;
  excerpt: string | null;
  wordCount: number;
  readingTime: number;
  status: ArticleStatus;
  errorMessage: string | null;
  liked: boolean;
  archived: boolean;
  folderId: string | null;
  progressFraction: number;
  progressPosition: number;
  savedAt: string;
  updatedAt: string;
}

export interface HighlightEntity {
  id: string;
  articleId: string;
  quoteExact: string;
  quotePrefix: string;
  quoteSuffix: string;
  startOffset: number;
  endOffset: number;
  color: HighlightColor;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TagEntity {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
}

export interface ArticleTagCrossRef {
  articleId: string;
  tagId: string;
}

export interface ReaderPreferencesEntity {
  id: number;
  theme: ReaderTheme;
  autoDark: boolean;
  condensed: boolean;
  thumbnails: boolean;
  font: ReaderFont;
  fontSize: number; // 1..7
  width: number; // 1..3
  justify: boolean;
}

export interface LibraryCounts {
  unread: number;
  liked: number;
  archived: number;
  highlights: number;
}

export interface NoteWithArticleTitle {
  highlightId: string;
  articleId: string;
  articleTitle: string;
  quoteExact: string;
  comment: string | null;
  color: HighlightColor;
  updatedAt: string;
}

export interface SelectionDescriptorPayload {
  quote: {
    exact: string;
    prefix: string;
    suffix: string;
  };
  position: {
    start: number;
    end: number;
  };
}

export interface LocalLibraryState {
  folders: FolderEntity[];
  articles: ArticleEntity[];
  highlights: HighlightEntity[];
  tags: TagEntity[];
  articleTags: ArticleTagCrossRef[];
  preferences: ReaderPreferencesEntity;
}
