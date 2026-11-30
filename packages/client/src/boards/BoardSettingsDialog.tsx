import { LIMITS } from '@kanban/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { errorMessage } from '../api/client';

interface Props {
  name: string;
  cardCount: number;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** Lets the owner rename or delete the board. */
export function BoardSettingsDialog({
  name,
  cardCount,
  onRename,
  onDelete,
  onClose,
}: Props) {
  const [newName, setNewName] = useState(name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rename = useMutation({ mutationFn: onRename, onSuccess: onClose });
  const remove = useMutation({ mutationFn: onDelete });
  const busy = rename.isPending || remove.isPending;
  const failure = rename.error ?? remove.error;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (trimmed === name) {
      onClose();
      return;
    }
    remove.reset();
    rename.mutate(trimmed);
  };
  const onConfirmDelete = () => {
    rename.reset();
    remove.mutate();
  };

  return (
    // Clicking the dimmed area closes the dialog (Escape does too, for keyboard users).
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <dialog
        open
        className="dialog"
        aria-modal="true"
        aria-labelledby="board-settings-title"
      >
        <form onSubmit={onSubmit}>
          <h2 id="board-settings-title" className="dialog-title">
            Board settings
          </h2>
          <label>
            Board name
            <input
              value={newName}
              maxLength={LIMITS.boardNameMax}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </label>
          {confirmDelete && (
            <div className="banner banner-warning" role="alert">
              This deletes the board and its {cardCount}{' '}
              {cardCount === 1 ? 'card' : 'cards'} for every member. It can't be undone.
            </div>
          )}
          {failure && (
            <p className="form-error" role="alert">
              {errorMessage(failure)}
            </p>
          )}
          <div className="dialog-actions">
            {confirmDelete ? (
              <button
                type="button"
                className="button-danger"
                disabled={busy}
                onClick={onConfirmDelete}
              >
                Confirm delete
              </button>
            ) : (
              <button
                type="button"
                className="button-ghost"
                onClick={() => setConfirmDelete(true)}
              >
                Delete board
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="button-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button-primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
