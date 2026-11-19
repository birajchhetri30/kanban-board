import { type Card, LIMITS } from '@kanban/shared';
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useState,
} from 'react';
import { formatDate, timeAgo } from '../format';
import type { RemoteEdit } from './useBoardSync';

interface Props {
  card: Card;
  canEdit: boolean;
  /** The latest change someone else made to any card (for the "updated by" banner). */
  lastRemoteEdit: RemoteEdit | null;
  onSave: (fields: { title?: string; description?: string }) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** Card details. Editors can change the title and description, or delete the card. */
export function CardDialog({
  card,
  canEdit,
  lastRemoteEdit,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Remote edits up to this one were already seen (made before opening, or loaded).
  const [seenSeq, setSeenSeq] = useState(lastRemoteEdit?.seq ?? 0);

  // Someone else changed this card while the dialog is open: warn before overwriting.
  const editedByOther =
    lastRemoteEdit?.cardId === card.id && lastRemoteEdit.seq > seenSeq
      ? lastRemoteEdit
      : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const loadTheirVersion = () => {
    setTitle(card.title);
    setDescription(card.description);
    setSeenSeq(lastRemoteEdit?.seq ?? 0);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const fields: { title?: string; description?: string } = {};
    if (title.trim() && title.trim() !== card.title) fields.title = title.trim();
    if (description !== card.description) fields.description = description;
    if (Object.keys(fields).length > 0) await onSave(fields);
    onClose();
  };

  // Ctrl+Enter (Cmd+Enter on a Mac) in either field saves.
  const saveOnCtrlEnter = (
    e: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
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
        aria-labelledby="card-dialog-title"
      >
        <form onSubmit={onSubmit}>
          <h2 id="card-dialog-title" className="visually-hidden">
            Card details
          </h2>
          <p className="dialog-meta">
            Created {formatDate(card.createdAt)}
            {card.createdBy && <> by {card.createdBy.name}</>}
            {card.updatedAt !== card.createdAt && (
              <> · changed {timeAgo(card.updatedAt)}</>
            )}
          </p>
          {editedByOther && (
            <div className="banner banner-warning" role="alert">
              {editedByOther.by.name} just updated this card. Saving will replace their
              changes.
              <button type="button" className="button-link" onClick={loadTheirVersion}>
                Load their version
              </button>
            </div>
          )}
          {canEdit ? (
            <>
              <div className="field">
                <label>
                  Title
                  <input
                    value={title}
                    maxLength={LIMITS.cardTitleMax}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={saveOnCtrlEnter}
                    required
                  />
                </label>
                <CharCount length={title.length} max={LIMITS.cardTitleMax} />
              </div>
              <div className="field">
                <label>
                  Description
                  <textarea
                    rows={6}
                    value={description}
                    maxLength={LIMITS.cardDescriptionMax}
                    onChange={(e) => setDescription(e.target.value)}
                    onKeyDown={saveOnCtrlEnter}
                  />
                </label>
                <CharCount length={description.length} max={LIMITS.cardDescriptionMax} />
              </div>
            </>
          ) : (
            <>
              <p className="dialog-title">{card.title}</p>
              <p className="dialog-description">
                {card.description || 'No description.'}
              </p>
            </>
          )}
          <div className="dialog-actions">
            {canEdit &&
              (confirmDelete ? (
                <button
                  type="button"
                  className="button-danger"
                  onClick={() => void onDelete()}
                >
                  Confirm delete
                </button>
              ) : (
                <button
                  type="button"
                  className="button-ghost"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </button>
              ))}
            <span className="spacer" />
            {canEdit && (
              <span className="dialog-hint" aria-hidden="true">
                <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to save
              </span>
            )}
            <button type="button" className="button-ghost" onClick={onClose}>
              {canEdit ? 'Cancel' : 'Close'}
            </button>
            {canEdit && (
              <button type="submit" className="button-primary">
                Save
              </button>
            )}
          </div>
        </form>
      </dialog>
    </div>
  );
}

/** "12/200" on the label's line; turns amber near the limit. */
function CharCount({ length, max }: { length: number; max: number }) {
  return (
    <span
      className={`char-count${length >= max * 0.9 ? ' char-count-near' : ''}`}
      aria-hidden="true"
    >
      {length}/{max}
    </span>
  );
}
