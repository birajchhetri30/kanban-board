import type { Column } from '@kanban/shared';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { AddCardForm } from './AddCardForm';
import { CardItem } from './CardItem';
import type { CardActivity } from './useBoardSync';

interface Props {
  column: Column;
  canEdit: boolean;
  /** Only cards whose title or description contain this text are shown. */
  filter: string;
  activity: Record<string, CardActivity>;
  onOpenCard: (cardId: string) => void;
  onAddCard: (columnId: string, title: string) => Promise<void>;
}

export function BoardColumn({
  column,
  canEdit,
  filter,
  activity,
  onOpenCard,
  onAddCard,
}: Props) {
  // The list itself is a drop target, so cards can be dropped into an empty column.
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const query = filter.trim().toLowerCase();
  const cards = query
    ? column.cards.filter((card) =>
        `${card.title}
${card.description}`
          .toLowerCase()
          .includes(query),
      )
    : column.cards;

  return (
    // The stage class colours the dot next to the name (To Do, In Progress, Done).
    <section
      className={`column column-stage-${column.position}`}
      aria-label={column.name}
    >
      <h2 className="column-title">
        {column.name}{' '}
        <span className="column-count">
          {query ? `${cards.length}/${column.cards.length}` : column.cards.length}
        </span>
      </h2>
      <SortableContext
        items={cards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul ref={setNodeRef} className={`card-list${isOver ? ' card-list-over' : ''}`}>
          {cards.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              canEdit={canEdit}
              activity={activity[card.id]}
              onOpen={onOpenCard}
            />
          ))}
          {/* Shown inside the drop area when it has no cards. Hidden from screen readers
              (and from the list's items); the column count already says 0. */}
          {cards.length === 0 && (
            <li className="card-list-note" aria-hidden="true">
              {column.cards.length === 0 ? 'No cards yet' : 'No matching cards'}
            </li>
          )}
        </ul>
      </SortableContext>
      {canEdit && (
        <AddCardForm
          columnName={column.name}
          onAdd={(title) => onAddCard(column.id, title)}
        />
      )}
    </section>
  );
}
