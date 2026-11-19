import type { Column } from '@kanban/shared';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { AddCardForm } from './AddCardForm';
import { CardItem } from './CardItem';

interface Props {
  column: Column;
  canEdit: boolean;
  onOpenCard: (cardId: string) => void;
  onAddCard: (columnId: string, title: string) => Promise<void>;
}

export function BoardColumn({ column, canEdit, onOpenCard, onAddCard }: Props) {
  // The list itself is a drop target, so cards can be dropped into an empty column.
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    // The stage class colours the dot next to the name (To Do, In Progress, Done).
    <section
      className={`column column-stage-${column.position}`}
      aria-label={column.name}
    >
      <h2 className="column-title">
        {column.name} <span className="column-count">{column.cards.length}</span>
      </h2>
      <SortableContext
        items={column.cards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul ref={setNodeRef} className={`card-list${isOver ? ' card-list-over' : ''}`}>
          {column.cards.map((card) => (
            <CardItem key={card.id} card={card} canEdit={canEdit} onOpen={onOpenCard} />
          ))}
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
