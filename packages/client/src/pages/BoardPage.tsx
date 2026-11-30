import { type BoardDetail, type Column, EDIT_ROLES, type UserRef } from '@kanban/shared';
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError, errorMessage } from '../api/client';
import { api, queryKeys } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { BoardColumn } from '../boards/BoardColumn';
import { findCard, setName } from '../boards/boardCache';
import { BoardSettingsDialog } from '../boards/BoardSettingsDialog';
import { CardDialog } from '../boards/CardDialog';
import { dropTarget } from '../boards/dropTarget';
import { MembersPanel } from '../boards/MembersPanel';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BoardSkeleton } from '../components/Skeleton';
import { useBoardSync } from '../boards/useBoardSync';
import { useNotices } from '../notices/NoticeContext';
import { useSocket } from '../socket/SocketContext';

export function BoardPage() {
  const { boardId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotices();
  const { status } = useSocket();
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const deletingRef = useRef(false);
  const [filter, setFilter] = useState('');

  const query = useQuery({
    queryKey: queryKeys.board(boardId),
    queryFn: () => api.getBoard(boardId),
  });
  // Same query as the members panel, so the count on the button and the panel agree.
  const members = useQuery({
    queryKey: queryKeys.members(boardId),
    queryFn: () => api.listMembers(boardId),
  });

  const onAccessLost = useCallback(
    (message: string) => {
      // The server tells us about our own delete too; deleteBoard below handles that.
      if (deletingRef.current) return;
      notify(message, 'error');
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards });
      navigate('/boards', { replace: true });
    },
    [navigate, notify, queryClient],
  );
  // Someone deleted the card that is open here: close it and say who did it.
  const onRemoteDelete = useCallback(
    (cardId: string, by: UserRef) => {
      if (cardId !== openCardId) return;
      setOpenCardId(null);
      notify(`${by.name} deleted this card`);
    },
    [openCardId, notify],
  );
  const sync = useBoardSync(boardId, { onNotice: notify, onAccessLost, onRemoteDelete });

  const board = query.data;
  const openCard = board && openCardId ? findCard(board, openCardId) : undefined;

  const sensors = useSensors(
    // A short distance before dragging starts, so a click still opens the card.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (query.isPending) return <BoardSkeleton />;
  if (query.isError || !board) {
    const notFound = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <div className="empty-state">
        <p>
          {notFound
            ? 'This board does not exist, or you are not a member.'
            : errorMessage(query.error)}
        </p>
        <Link to="/boards">Back to your boards</Link>
      </div>
    );
  }

  const canEdit = EDIT_ROLES.includes(board.role);
  const draggingCard = draggingId ? findCard(board, draggingId) : undefined;
  const progress = boardProgress(board);

  const renameBoard = async (name: string) => {
    const renamed = await api.renameBoard(boardId, name);
    queryClient.setQueryData<BoardDetail>(queryKeys.board(boardId), (b) =>
      b ? setName(b, renamed.name) : b,
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.boards });
  };
  const deleteBoard = async () => {
    deletingRef.current = true;
    try {
      await api.deleteBoard(boardId);
    } catch (error) {
      deletingRef.current = false;
      throw error;
    }
    notify(`“${board.name}” was deleted`);
    void queryClient.invalidateQueries({ queryKey: queryKeys.boards });
    navigate('/boards', { replace: true });
  };

  const onDragStart = ({ active }: DragStartEvent) => setDraggingId(String(active.id));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggingId(null);
    const target = dropTarget(board, String(active.id), over ? String(over.id) : null);
    if (target) void sync.moveCard(String(active.id), target.toColumnId, target.position);
  };

  return (
    <div className="board-page">
      {/* React moves <title> into the document head. */}
      <title>{`${board.name} · Kanban Board`}</title>
      <div className="board-header">
        <div className="board-title">
          <Link to="/boards" className="back-link" aria-label="Back to boards">
            <Icon name="arrowLeft" size={18} />
          </Link>
          <h1>{board.name}</h1>
          <span className={`role-badge role-${board.role}`}>{board.role}</span>
        </div>
        <div className="board-tools">
          <PresenceList users={sync.presence} />
          {/* The panel floats under the button, over the board, so the columns keep
              their width while it is open. */}
          <div className="members-anchor">
            <button
              type="button"
              className="button-ghost"
              aria-pressed={showMembers}
              onClick={() => setShowMembers((v) => !v)}
            >
              <Icon name="users" />
              Members
              {members.data && (
                <span className="count-badge" aria-hidden="true">
                  {members.data.length}
                </span>
              )}
            </button>
            {showMembers && (
              <MembersPanel
                boardId={board.id}
                role={board.role}
                onClose={() => setShowMembers(false)}
              />
            )}
          </div>
          {board.role === 'owner' && (
            <button
              type="button"
              className="button-ghost"
              onClick={() => setShowSettings(true)}
            >
              <Icon name="sliders" />
              Settings
            </button>
          )}
        </div>
      </div>

      <div className="board-toolbar">
        <label className="board-filter">
          <Icon name="search" />
          <span className="visually-hidden">Filter cards</span>
          <input
            type="search"
            placeholder="Filter cards"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        <div className="board-progress">
          <span>
            <strong>{progress.done}</strong> of {progress.total} cards done
          </span>
          <span className="progress-track" aria-hidden="true">
            <span className="progress-fill" style={{ width: `${progress.percent}%` }} />
          </span>
        </div>
      </div>

      {status !== 'connected' && (
        <output className="banner banner-warning">
          <Icon name="wifiOff" />
          {status === 'connecting'
            ? 'Connecting…'
            : 'Reconnecting… changes will sync when the connection is back.'}
        </output>
      )}
      {!canEdit && (
        <div className="banner banner-info">
          <Icon name="info" />
          You are a viewer: you see live changes but can't edit.
        </div>
      )}

      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDraggingId(null)}
      >
        <div className="columns">
          {board.columns.map((column) => (
            <BoardColumn
              key={column.id}
              column={column}
              canEdit={canEdit}
              filter={filter}
              activity={sync.activity}
              onOpenCard={setOpenCardId}
              onAddCard={sync.createCard}
            />
          ))}
        </div>
        {/* No drop animation: if the card moves while it plays (our own optimistic move
              into another column, or someone else's move a moment later), the animation
              loses its target and the preview stays stuck on screen. */}
        <DragOverlay dropAnimation={null}>
          {draggingCard && <div className="card card-overlay">{draggingCard.title}</div>}
        </DragOverlay>
      </DndContext>

      {showSettings && (
        <BoardSettingsDialog
          name={board.name}
          cardCount={progress.total}
          onRename={renameBoard}
          onDelete={deleteBoard}
          onClose={() => setShowSettings(false)}
        />
      )}
      {openCard && (
        <CardDialog
          key={openCard.id}
          card={openCard}
          canEdit={canEdit}
          lastRemoteEdit={sync.lastRemoteEdit}
          onSave={(fields) => sync.updateCard(openCard.id, fields)}
          onDelete={async () => {
            setOpenCardId(null);
            await sync.deleteCard(openCard.id);
          }}
          onClose={() => setOpenCardId(null)}
        />
      )}
    </div>
  );
}

/** Cards in the last column (Done) out of all cards on the board. */
function boardProgress(board: BoardDetail) {
  const total = board.columns.reduce((sum, column) => sum + column.cards.length, 0);
  const last = board.columns.reduce<Column | undefined>(
    (latest, column) => (!latest || column.position > latest.position ? column : latest),
    undefined,
  );
  const done = last?.cards.length ?? 0;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** Initials of everyone viewing the board right now. */
function PresenceList({ users }: { users: UserRef[] }) {
  const { user: me } = useAuth();
  return (
    <ul className="presence" aria-label="Viewing now">
      {users.map((u) => (
        <Avatar
          key={u.id}
          as="li"
          user={u}
          title={u.id === me?.id ? `${u.name} (you)` : u.name}
        />
      ))}
    </ul>
  );
}
