import type { Card } from '@kanban/shared';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Props {
  card: Card;
  canEdit: boolean;
  onOpen: (cardId: string) => void;
}

/**
 * One card. Editors drag it by the handle (mouse, touch or keyboard: focus the handle,
 * press Space, use the arrow keys, Space again to drop). Clicking the title opens it.
 */
export function CardItem({ card, canEdit, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: card.id,
      disabled: !canEdit,
    });

  return (
    <li
      ref={setNodeRef}
      className={`card${isDragging ? ' card-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {canEdit && (
        <button
          type="button"
          className="card-handle"
          aria-label={`Move card: ${card.title}`}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </button>
      )}
      <button type="button" className="card-open" onClick={() => onOpen(card.id)}>
        <span className="card-title">{card.title}</span>
        {card.description && (
          <span className="card-has-description" aria-label="Has details">
            ≡
          </span>
        )}
      </button>
    </li>
  );
}
