import type {
  Ack,
  AckData,
  BoardDetail,
  ClientPayloads,
  ServerPayloads,
  UserRef,
} from '@kanban/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { queryKeys } from '../api/endpoints';
import { useSocket } from '../socket/SocketContext';
import {
  addCard,
  findCard,
  moveCard,
  removeCard,
  setName,
  setRole,
  updateCard,
} from './boardCache';

/** How long a card counts as "recently moved by me" for conflict notices. */
export const CONFLICT_WINDOW_MS = 5000;

/** How long a card stays highlighted after someone else changes it. */
export const ACTIVITY_MS = 4000;

/** Someone else just added, moved or edited this card (shown as a highlight). */
export interface CardActivity {
  by: UserRef;
  action: 'added' | 'moved' | 'edited';
  /** Increases with every activity, so a repeated change restarts the highlight. */
  seq: number;
}

/** Someone else's edit. `seq` increases with every remote edit, so newer ones compare higher. */
export interface RemoteEdit {
  cardId: string;
  by: UserRef;
  seq: number;
}

interface Options {
  onNotice: (message: string, tone?: 'info' | 'error') => void;
  /** Called when the user lost access (removed, board deleted, or never a member). */
  onAccessLost: (message: string) => void;
  /** Called when someone else deletes a card (e.g. to close it if it's open). */
  onRemoteDelete?: (cardId: string, by: UserRef) => void;
}

type EmitWithAck = <E extends keyof ClientPayloads>(
  event: E,
  payload: ClientPayloads[E],
) => Promise<Ack<AckData[E]>>;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Keeps one board in sync with the server (docs/realtime-protocol.md):
 * - joins the board's room whenever the socket connects, then reloads the board so
 *   nothing missed before joining (or while offline) is lost,
 * - applies other people's changes from broadcasts to the React Query cache,
 * - sends this user's changes as socket events and applies the acknowledged result
 *   (moves are applied immediately and undone if the server says no),
 * - tells the user when someone else's change overrides theirs.
 */
export function useBoardSync(
  boardId: string,
  { onNotice, onAccessLost, onRemoteDelete }: Options,
) {
  const { socket } = useSocket();
  const queryClient = useQueryClient();
  const key = useMemo(() => queryKeys.board(boardId), [boardId]);
  const [presence, setPresence] = useState<UserRef[]>([]);
  const [lastRemoteEdit, setLastRemoteEdit] = useState<RemoteEdit | null>(null);
  const [activity, setActivity] = useState<Record<string, CardActivity>>({});
  const activitySeq = useRef(0);
  const recentMoves = useRef(new Map<string, number>());
  const editSeq = useRef(0);

  // Called from inside effects (socket listeners) with the latest props, without making
  // the effects re-subscribe every time the parent re-renders.
  const noticeFromEffect = useEffectEvent((message: string) => onNotice(message));
  const accessLostFromEffect = useEffectEvent((message: string) => onAccessLost(message));
  const remoteDeleteFromEffect = useEffectEvent((cardId: string, by: UserRef) =>
    onRemoteDelete?.(cardId, by),
  );

  const getBoard = useCallback(
    () => queryClient.getQueryData<BoardDetail>(key),
    [queryClient, key],
  );
  const setBoard = useCallback(
    (update: (board: BoardDetail) => BoardDetail) =>
      queryClient.setQueryData<BoardDetail>(key, (board) =>
        board ? update(board) : board,
      ),
    [queryClient, key],
  );

  /**
   * Loads the board again with a request that starts now. Any request already in flight
   * is cancelled first: it may have been answered before a recent change, and (during the
   * first load) React Query would otherwise reuse it instead of starting a new one.
   */
  const reload = useCallback(async () => {
    await queryClient.cancelQueries({ queryKey: key });
    await queryClient.invalidateQueries({ queryKey: key });
  }, [queryClient, key]);

  // Join on every (re)connect, and leave when the page closes.
  useEffect(() => {
    if (!socket) return;
    const emit = socket.emitWithAck.bind(socket) as EmitWithAck;
    const join = async () => {
      const ack = await emit('joinBoard', { boardId });
      if (!ack.ok) {
        accessLostFromEffect(ack.error.message);
        return;
      }
      setPresence(ack.data.presence);
      // Load after joining, so no change made before we joined can be missed.
      await reload();
    };
    // While offline we don't know who's there, so show nobody rather than stale names.
    const clearPresence = () => setPresence([]);
    if (socket.connected) void join();
    socket.on('connect', join);
    socket.on('disconnect', clearPresence);
    return () => {
      socket.off('connect', join);
      socket.off('disconnect', clearPresence);
      if (socket.connected) socket.emit('leaveBoard', { boardId }, () => undefined);
    };
  }, [socket, boardId, reload]);

  // Other people's changes.
  useEffect(() => {
    if (!socket) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    /** Highlights a card for a few seconds with who changed it. */
    const highlight = (cardId: string, by: UserRef, action: CardActivity['action']) => {
      activitySeq.current += 1;
      const entry = { by, action, seq: activitySeq.current };
      setActivity((all) => ({ ...all, [cardId]: entry }));
      const timer = setTimeout(() => {
        timers.delete(timer);
        // Only clear it if no newer change replaced this one in the meantime.
        setActivity((all) => {
          if (all[cardId] !== entry) return all;
          const rest = { ...all };
          delete rest[cardId];
          return rest;
        });
      }, ACTIVITY_MS);
      timers.add(timer);
    };
    const titleOf = (cardId: string) => {
      const board = getBoard();
      return board ? findCard(board, cardId)?.title : undefined;
    };

    // If a load is in flight, its response may predate this change and would overwrite
    // it. Restarting the load makes sure the response we keep includes the change.
    const applyRemote = (update: (board: BoardDetail) => BoardDetail) => {
      setBoard(update);
      if (queryClient.isFetching({ queryKey: key }) > 0) void reload();
    };

    const onCreated = ({ card, by }: ServerPayloads['cardCreated']) => {
      applyRemote((b) => addCard(b, card));
      highlight(card.id, by, 'added');
    };
    const onMoved = (move: ServerPayloads['cardMoved']) => {
      const movedAt = recentMoves.current.get(move.cardId);
      if (movedAt && Date.now() - movedAt < CONFLICT_WINDOW_MS) {
        noticeFromEffect(`${move.by.name} moved “${titleOf(move.cardId)}” after you`);
      }
      applyRemote((b) => moveCard(b, move));
      highlight(move.cardId, move.by, 'moved');
    };
    const onUpdated = ({ card, by }: ServerPayloads['cardUpdated']) => {
      editSeq.current += 1;
      setLastRemoteEdit({ cardId: card.id, by, seq: editSeq.current });
      applyRemote((b) => updateCard(b, card));
      highlight(card.id, by, 'edited');
    };
    const onDeleted = ({ cardId, by }: ServerPayloads['cardDeleted']) => {
      remoteDeleteFromEffect(cardId, by);
      applyRemote((b) => removeCard(b, cardId));
    };
    const onPresence = (p: ServerPayloads['presence']) => {
      if (p.boardId === boardId) setPresence(p.users);
    };
    const onAccessChanged = ({ boardId: id, role }: ServerPayloads['accessChanged']) => {
      if (id !== boardId) return;
      if (role === null) {
        accessLostFromEffect('You no longer have access to this board');
      } else {
        setBoard((b) => setRole(b, role));
        noticeFromEffect(`Your role on this board is now ${role}`);
      }
    };

    const onRenamed = ({ boardId: id, name }: ServerPayloads['boardRenamed']) => {
      if (id === boardId) applyRemote((b) => setName(b, name));
    };

    socket.on('cardCreated', onCreated);
    socket.on('cardMoved', onMoved);
    socket.on('cardUpdated', onUpdated);
    socket.on('cardDeleted', onDeleted);
    socket.on('presence', onPresence);
    socket.on('accessChanged', onAccessChanged);
    socket.on('boardRenamed', onRenamed);
    return () => {
      socket.off('cardCreated', onCreated);
      socket.off('cardMoved', onMoved);
      socket.off('cardUpdated', onUpdated);
      socket.off('cardDeleted', onDeleted);
      socket.off('presence', onPresence);
      socket.off('accessChanged', onAccessChanged);
      socket.off('boardRenamed', onRenamed);
      for (const timer of timers) clearTimeout(timer);
    };
  }, [socket, boardId, getBoard, setBoard, queryClient, key, reload]);

  /** Sends an event and returns the ack data, or throws with the server's message. */
  const send = async <E extends keyof ClientPayloads>(
    event: E,
    payload: ClientPayloads[E],
  ) => {
    if (!socket?.connected) throw new Error('Not connected. Your change was not saved.');
    const timed = socket.timeout(5000);
    const emit = timed.emitWithAck.bind(timed) as EmitWithAck;
    let ack: Ack<AckData[E]>;
    try {
      ack = await emit(event, payload);
    } catch {
      throw new Error('The server did not respond. Your change may not have been saved.');
    }
    if (!ack.ok) throw new Error(ack.error.message);
    return ack.data;
  };

  /** Runs a change and reports failures as a notice instead of throwing. */
  const attempt = async (action: () => Promise<void>, rollback?: () => void) => {
    try {
      await action();
    } catch (error) {
      rollback?.();
      onNotice(errorText(error), 'error');
    }
  };

  return {
    presence,
    lastRemoteEdit,
    /** Cards someone else changed in the last few seconds, by card id. */
    activity,

    createCard: (columnId: string, title: string) =>
      attempt(async () => {
        const { card } = await send('createCard', { boardId, columnId, title });
        setBoard((b) => addCard(b, card));
      }),

    moveCard: (cardId: string, toColumnId: string, position: number) => {
      const before = getBoard();
      recentMoves.current.set(cardId, Date.now());
      // Optimistic: show the move now, confirm or undo when the ack arrives.
      setBoard((b) => moveCard(b, { cardId, toColumnId, position }));
      return attempt(
        async () => {
          const result = await send('moveCard', {
            boardId,
            cardId,
            toColumnId,
            position,
          });
          setBoard((b) => moveCard(b, result)); // the server may have clamped the position
        },
        () => {
          if (before) queryClient.setQueryData(key, before);
          void reload();
        },
      );
    },

    updateCard: (cardId: string, fields: { title?: string; description?: string }) =>
      attempt(async () => {
        const { card } = await send('updateCard', { boardId, cardId, ...fields });
        setBoard((b) => updateCard(b, card));
      }),

    deleteCard: (cardId: string) =>
      attempt(async () => {
        await send('deleteCard', { boardId, cardId });
        setBoard((b) => removeCard(b, cardId));
      }),
  };
}
