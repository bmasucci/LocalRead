import { Folder, Plus, Trash2 } from 'lucide-react';
import type { FolderEntity, LibraryCounts, LibrarySection } from '../types';

interface SectionsPaneProps {
  activeSection: LibrarySection;
  activeFolderId: string | null;
  counts: LibraryCounts;
  folders: FolderEntity[];
  onSelectSection: (section: LibrarySection) => void;
  onSelectFolder: (folderId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onAddClick: () => void;
  onNewFolderClick: () => void;
}

const SECTION_ITEMS: Array<{
  id: 'unread' | 'liked' | 'archived' | 'notes';
  label: string;
  countKey: keyof LibraryCounts;
}> = [
  { id: 'unread', label: 'Reading List', countKey: 'unread' },
  { id: 'liked', label: 'Liked', countKey: 'liked' },
  { id: 'archived', label: 'Archive', countKey: 'archived' },
  { id: 'notes', label: 'Highlights', countKey: 'highlights' },
];

export function SectionsPane({
  activeSection,
  activeFolderId,
  counts,
  folders,
  onSelectSection,
  onSelectFolder,
  onDeleteFolder,
  onAddClick,
  onNewFolderClick,
}: SectionsPaneProps) {
  return (
    <aside className="flex h-full w-full flex-col gap-2 overflow-y-auto bg-zinc-50/60 p-4 text-zinc-900">
      <div className="flex items-center justify-between">
        <h1 className="text-base font-semibold tracking-tight text-zinc-900">LocalRead</h1>
      </div>

      <button
        type="button"
        onClick={onAddClick}
        className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
      >
        <Plus className="h-4 w-4" />
        Save URL or Note
      </button>

      <hr className="my-2 border-zinc-200" />

      <nav className="flex flex-col gap-0.5" aria-label="Library sections">
        {SECTION_ITEMS.map((item) => {
          const isActive = activeSection === item.id && activeFolderId === null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                isActive
                  ? 'bg-indigo-50 font-medium text-indigo-700'
                  : 'text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              <span>{item.label}</span>
              <span className="text-xs text-zinc-500">{counts[item.countKey]}</span>
            </button>
          );
        })}
      </nav>

      <hr className="my-2 border-zinc-200" />

      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Folders
        </span>
        <button
          type="button"
          onClick={onNewFolderClick}
          className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
        >
          + New
        </button>
      </div>

      <div className="flex flex-col gap-0.5">
        {folders.length === 0 ? (
          <p className="px-2 py-1 text-xs text-zinc-400">No folders yet</p>
        ) : (
          folders.map((folder) => {
            const isSelected = activeFolderId === folder.id;
            return (
              <div
                key={folder.id}
                className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 font-medium text-indigo-700'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectFolder(folder.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{folder.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteFolder(folder.id)}
                  title="Delete folder"
                  aria-label={`Delete folder ${folder.name}`}
                  className="ml-1 hidden rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 group-hover:block"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
