import type { Card } from '@kanban/shared';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icon } from '../components/Icon';
import { formatDate, timeAgo } from '../format';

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
          <Icon name="grip" />
        </button>
      )}
      <button type="button" className="card-open" onClick={() => onOpen(card.id)}>
        <span className="card-title">{card.title}</span>
        {/* The preview and date are for sighted users scanning the board; the button's
            name stays the title, and the dialog has the full text. */}
        {card.description && (
          <span className="card-preview" aria-hidden="true">
            {card.description}
          </span>
        )}
        <span className="card-meta">
          {card.description && (
            <span className="card-has-description">
              <Icon name="text" size={13} />
              <span className="visually-hidden">Has details</span>
            </span>
          )}
          <span
            className="card-time"
            title={`Last changed ${formatDate(card.updatedAt)}`}
            aria-hidden="true"
          >
            <Icon name="clock" size={13} />
            {timeAgo(card.updatedAt)}
          </span>
        </span>
      </button>
    </li>
  );
}
