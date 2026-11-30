import { LIMITS } from '@kanban/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { errorMessage } from '../api/client';
import { api, queryKeys } from '../api/endpoints';
import { BoardListSkeleton } from '../components/Skeleton';
import { toneClass } from '../components/tone';
import { useSocket } from '../socket/SocketContext';

export function BoardsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { socket } = useSocket();
  const boards = useQuery({ queryKey: queryKeys.boards, queryFn: api.listBoards });
  const [name, setName] = useState('');

  // Added to a board, removed from one, given another role, or a board was renamed or
  // deleted: load the list again.
  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards });
    };
    socket.on('accessChanged', refresh);
    socket.on('boardRenamed', refresh);
    return () => {
      socket.off('accessChanged', refresh);
      socket.off('boardRenamed', refresh);
    };
  }, [socket, queryClient]);

  const create = useMutation({
    mutationFn: (boardName: string) => api.createBoard(boardName),
    onSuccess: async (board) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.boards });
      navigate(`/boards/${board.id}`);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) create.mutate(name.trim());
  };

  return (
    <div className="boards-page">
      <title>Your boards · Kanban Board</title>
      <div className="page-heading">
        <h1>Your boards</h1>
        <form className="inline-form" onSubmit={onSubmit}>
          <label className="visually-hidden" htmlFor="new-board">
            New board name
          </label>
          <input
            id="new-board"
            placeholder="New board name"
            value={name}
            maxLength={LIMITS.boardNameMax}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="button-primary" disabled={create.isPending}>
            Create board
          </button>
        </form>
      </div>
      {create.isError && (
        <p className="form-error" role="alert">
          {errorMessage(create.error)}
        </p>
      )}

      {boards.isPending && <BoardListSkeleton />}
      {boards.isError && (
        <p className="form-error" role="alert">
          {errorMessage(boards.error)}
        </p>
      )}
      {boards.data?.length === 0 && (
        <div className="empty-state welcome">
          {/* A tiny board drawing: three columns with a few cards. */}
          <div className="welcome-art" aria-hidden="true">
            <span>
              <i />
              <i />
            </span>
            <span>
              <i />
            </span>
            <span>
              <i />
              <i />
              <i />
            </span>
          </div>
          <h2>No boards yet</h2>
          <p>
            Create one with the box above, or ask someone to add you to theirs. Every
            board starts with To Do, In Progress and Done.
          </p>
        </div>
      )}
      <ul className="board-grid">
        {boards.data?.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`} className="board-tile">
              <span
                className={`board-monogram ${toneClass(board.id)}`}
                aria-hidden="true"
              >
                {board.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="board-tile-name">{board.name}</span>
              <span className="board-tile-meta">
                <span className={`role-badge role-${board.role}`}>{board.role}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
