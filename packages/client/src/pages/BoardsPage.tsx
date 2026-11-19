import { LIMITS } from '@kanban/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { errorMessage } from '../api/client';
import { api, queryKeys } from '../api/endpoints';
import { toneClass } from '../components/tone';

export function BoardsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const boards = useQuery({ queryKey: queryKeys.boards, queryFn: api.listBoards });
  const [name, setName] = useState('');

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

      {boards.isPending && <p className="muted">Loading boards…</p>}
      {boards.isError && (
        <p className="form-error" role="alert">
          {errorMessage(boards.error)}
        </p>
      )}
      {boards.data?.length === 0 && (
        <p className="empty-state">
          No boards yet. Create one, or ask someone to add you to theirs.
        </p>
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
