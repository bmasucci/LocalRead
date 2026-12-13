import { Menu } from 'lucide-react';
import type { HighlightColor, NoteWithArticleTitle } from '../types';

interface NotesListPaneProps {
  notes: NoteWithArticleTitle[];
  onOpenArticle: (articleId: string) => void;
  onDeleteNote: (highlightId: string) => void;
  onOpenMenu?: () => void;
}

const COLOR_SWATCH: Record<HighlightColor, string> = {
  yellow: 'bg-[#ffde4a]',
  green: 'bg-[#bbf7d0]',
  blue: 'bg-[#bfdbfe]',
  pink: 'bg-[#fbcfe8]',
  purple: 'bg-[#e9d5ff]',
};

export function NotesListPane({
  notes,
  onOpenArticle,
  onDeleteNote,
  onOpenMenu,
}: NotesListPaneProps) {
  return (
    <section className="flex h-full w-full flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open sections menu"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <h2 className="text-base font-semibold text-zinc-900">Saved Highlights</h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {notes.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No highlights yet. Select text in any article and click Highlight.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-zinc-200">
            {notes.map((note) => (
              <div key={note.highlightId} className="flex flex-col gap-1.5 py-3 first:pt-0">
                <button
                  type="button"
                  onClick={() => onOpenArticle(note.articleId)}
                  className="flex flex-col gap-1 text-left hover:opacity-85"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                        COLOR_SWATCH[note.color] || COLOR_SWATCH.yellow
                      }`}
                    />
                    <span className="truncate text-xs font-medium text-zinc-500">
                      {note.articleTitle}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-900">&ldquo;{note.quoteExact}&rdquo;</p>
                  {note.comment && <p className="text-xs text-zinc-600">{note.comment}</p>}
                </button>
                <div>
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.highlightId)}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                  >
                    Delete highlight
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
