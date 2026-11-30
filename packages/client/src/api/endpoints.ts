import type { AuthResponse, BoardDetail, BoardSummary, Member } from '@kanban/shared';
import { apiFetch } from './client';

/** Every REST call the client makes. Card changes go over the socket instead. */
export const api = {
  register: (body: { email: string; name: string; password: string }) =>
    apiFetch<AuthResponse>('/auth/register', { method: 'POST', body }),
  login: (body: { email: string; password: string }) =>
    apiFetch<AuthResponse>('/auth/login', { method: 'POST', body }),

  listBoards: () => apiFetch<BoardSummary[]>('/boards'),
  createBoard: (name: string) =>
    apiFetch<BoardSummary>('/boards', { method: 'POST', body: { name } }),
  getBoard: (boardId: string) => apiFetch<BoardDetail>(`/boards/${boardId}`),

  renameBoard: (boardId: string, name: string) =>
    apiFetch<BoardSummary>(`/boards/${boardId}`, { method: 'PATCH', body: { name } }),
  deleteBoard: (boardId: string) =>
    apiFetch<void>(`/boards/${boardId}`, { method: 'DELETE' }),

  listMembers: (boardId: string) => apiFetch<Member[]>(`/boards/${boardId}/members`),
  addMember: (boardId: string, email: string, role: 'editor' | 'viewer') =>
    apiFetch<Member>(`/boards/${boardId}/members`, {
      method: 'POST',
      body: { email, role },
    }),
  changeMemberRole: (boardId: string, userId: string, role: 'editor' | 'viewer') =>
    apiFetch<Member>(`/boards/${boardId}/members/${userId}`, {
      method: 'PATCH',
      body: { role },
    }),
  removeMember: (boardId: string, userId: string) =>
    apiFetch<void>(`/boards/${boardId}/members/${userId}`, { method: 'DELETE' }),
};

/** React Query cache keys, in one place so invalidation can't miss a typo. */
export const queryKeys = {
  boards: ['boards'] as const,
  board: (boardId: string) => ['board', boardId] as const,
  members: (boardId: string) => ['members', boardId] as const,
};
