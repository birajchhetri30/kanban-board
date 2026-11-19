import { LIMITS } from '@kanban/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';

/** "Add a card" that turns into a small form. */
export function AddCardForm({
  columnName,
  onAdd,
}: {
  columnName: string;
  onAdd: (title: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const input = useRef<HTMLInputElement>(null);

  // Put the cursor in the field as soon as the form opens.
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    setTitle('');
    await onAdd(trimmed);
  };

  if (!open) {
    return (
      <button type="button" className="add-card-button" onClick={() => setOpen(true)}>
        <Icon name="plus" />
        Add a card
      </button>
    );
  }

  return (
    <form className="add-card-form" onSubmit={onSubmit}>
      <label className="visually-hidden" htmlFor={`add-${columnName}`}>
        New card in {columnName}
      </label>
      <input
        id={`add-${columnName}`}
        ref={input}
        placeholder="Card title"
        value={title}
        maxLength={LIMITS.cardTitleMax}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      />
      <div className="add-card-actions">
        <button type="submit" className="button-primary">
          Add
        </button>
        <button type="button" className="button-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
