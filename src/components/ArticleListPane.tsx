import { Menu, Search } from 'lucide-react';
import type { ArticleEntity, FolderEntity } from '../types';

interface ArticleListPaneProps {
  articles: ArticleEntity[];
  folders: FolderEntity[];
  selectedArticleId: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  onSelectArticle: (article: ArticleEntity) => void;
  onLoadMore: () => void;
  onAddClick: () => void;
  onOpenMenu?: () => void;
}

export function ArticleListPane({
  articles,
  folders,
  selectedArticleId,
  search,
  onSearchChange,
  onSelectArticle,
  onLoadMore,
  onAddClick,
  onOpenMenu,
}: ArticleListPaneProps) {
  const folderById = new Map(folders.map((f) => [f.id, f.name]));

  return (
    <section className="flex h-full w-full flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-zinc-200 p-3">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open sections menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search LocalRead"
            className="h-9 w-full rounded-md border border-zinc-300 bg-white pl-8 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={onAddClick}
          className="h-9 shrink-0 rounded-md border border-zinc-300 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Add
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {articles.length === 0 ? (
          <div className="p-6 text-center text-sm text-zinc-500">
            No articles match this view.
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200">
            {articles.map((article) => {
              const isSelected = article.id === selectedArticleId;
              const folderName = article.folderId ? folderById.get(article.folderId) : null;
              const metaParts = [
                article.domain || null,
                `${article.readingTime} min`,
                article.status === 'pending' ? 'Saving...' : null,
                article.status === 'failed' ? 'Failed' : null,
                folderName ? folderName : null,
              ].filter(Boolean);

              return (
                <li key={article.id}>
                  <button
                    type="button"
                    onClick={() => onSelectArticle(article)}
                    className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors ${
                      isSelected ? 'bg-indigo-50/70' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <span className="line-clamp-2 text-sm font-medium text-zinc-900">
                      {article.title}
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-zinc-500">
                        {metaParts.join(' · ')}
                      </span>
                      {article.progressFraction > 0.01 && (
                        <span className="shrink-0 text-[11px] text-zinc-400">
                          {Math.round(article.progressFraction * 100)}%
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {articles.length >= 60 && (
          <div className="p-4">
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Load more articles
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
