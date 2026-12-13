import { useState } from 'react';
import type { FolderEntity } from '../types';

interface AddLocalContentDialogProps {
  folders: FolderEntity[];
  defaultFolderId?: string | null;
  onDismiss: () => void;
  onSaveUrl: (url: string, fallbackTitle?: string, folderId?: string | null) => Promise<void>;
  onSaveNote: (title: string, body: string, folderId?: string | null) => void;
}

export function AddLocalContentDialog({
  folders,
  defaultFolderId = null,
  onDismiss,
  onSaveUrl,
  onSaveNote,
}: AddLocalContentDialogProps) {
  const [mode, setMode] = useState<'url' | 'note'>('url');
  const [url, setUrl] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const selectedFolder = folderId || null;
    if (mode === 'url') {
      if (!url.trim()) {
        setError('Enter a web URL (e.g. https://example.com/article)');
        return;
      }
      setSaving(true);
      try {
        await onSaveUrl(url.trim(), undefined, selectedFolder);
        onDismiss();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid URL');
      } finally {
        setSaving(false);
      }
    } else {
      onSaveNote(noteTitle, noteBody, selectedFolder);
      onDismiss();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold text-zinc-900">
          {mode === 'url' ? 'Save Link to Local Database' : 'New Offline Note'}
        </h2>

        <div className="mt-3 flex gap-2 border-b border-zinc-200 pb-2">
          <button
            type="button"
            onClick={() => {
              setMode('url');
              setError(null);
            }}
            className={`rounded-md px-3 py-1 text-sm font-medium ${
              mode === 'url'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            Web URL
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('note');
              setError(null);
            }}
            className={`rounded-md px-3 py-1 text-sm font-medium ${
              mode === 'note'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            Offline Note
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          {mode === 'url' ? (
            <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
              Article URL
              <input
                type="text"
                inputMode="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                autoFocus
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
                Title
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Title"
                  autoFocus
                  className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
                Note text
                <textarea
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Write your offline note..."
                  rows={5}
                  className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </>
          )}

          {folders.length > 0 && (
            <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
              Folder (optional)
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">No folder</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            disabled={saving}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Locally'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface CreateFolderDialogProps {
  onDismiss: () => void;
  onCreate: (name: string) => void;
}

export function CreateFolderDialog({ onDismiss, onCreate }: CreateFolderDialogProps) {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate(name.trim());
    onDismiss();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold text-zinc-900">New Folder</h2>
        <div className="mt-4">
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
            Folder name
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Research"
              autoFocus
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
          </label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
