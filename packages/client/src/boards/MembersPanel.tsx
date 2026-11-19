import type { Member, Role } from '@kanban/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { errorMessage } from '../api/client';
import { api, queryKeys } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';

type MemberRole = 'editor' | 'viewer';

/** Who's on the board. The owner can add people, change their role and remove them. */
export function MembersPanel({
  boardId,
  role,
  onClose,
}: {
  boardId: string;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: queryKeys.members(boardId),
    queryFn: () => api.listMembers(boardId),
  });
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<MemberRole>('editor');
  const isOwner = role === 'owner';

  // Escape closes the panel, like the card dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.members(boardId) });

  const add = useMutation({
    mutationFn: () => api.addMember(boardId, email.trim(), newRole),
    onSuccess: () => {
      setEmail('');
      void refresh();
    },
  });
  const changeRole = useMutation({
    mutationFn: ({ userId, to }: { userId: string; to: MemberRole }) =>
      api.changeMemberRole(boardId, userId, to),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(boardId, userId),
    onSettled: refresh,
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) add.mutate();
  };

  const failure = changeRole.error ?? remove.error;

  return (
    <aside className="members-panel" aria-label="Members">
      <div className="members-header">
        <h2>Members</h2>
        <button
          type="button"
          className="button-icon"
          aria-label="Close members"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      {members.isPending && <p className="muted">Loading…</p>}
      <ul className="member-list">
        {members.data?.map((m) => (
          <MemberRow
            key={m.user.id}
            member={m}
            editable={isOwner && m.role !== 'owner'}
            onChangeRole={(to) => changeRole.mutate({ userId: m.user.id, to })}
            onRemove={() => remove.mutate(m.user.id)}
          />
        ))}
      </ul>
      {failure && (
        <p className="form-error" role="alert">
          {errorMessage(failure)}
        </p>
      )}
      {isOwner && (
        <form className="member-form" onSubmit={onSubmit}>
          <h3>Add a member</h3>
          <label>
            Email of an existing account
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            Role
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as MemberRole)}
            >
              <option value="editor">Editor (can change cards)</option>
              <option value="viewer">Viewer (read-only)</option>
            </select>
          </label>
          {add.isError && (
            <p className="form-error" role="alert">
              {errorMessage(add.error)}
            </p>
          )}
          <button type="submit" className="button-primary" disabled={add.isPending}>
            Add member
          </button>
        </form>
      )}
    </aside>
  );
}

function MemberRow({
  member,
  editable,
  onChangeRole,
  onRemove,
}: {
  member: Member;
  editable: boolean;
  onChangeRole: (role: MemberRole) => void;
  onRemove: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const { user: me } = useAuth();
  const { user, role } = member;

  return (
    <li className="member-row">
      <Avatar user={user} decorative />
      <span className="member-who">
        <strong>
          {user.name}
          {user.id === me?.id && <span className="you-tag"> (you)</span>}
        </strong>
        <span className="muted">{user.email}</span>
      </span>
      {editable ? (
        <span className="member-actions">
          <select
            aria-label={`Role of ${user.name}`}
            value={role}
            onChange={(e) => onChangeRole(e.target.value as MemberRole)}
          >
            <option value="editor">editor</option>
            <option value="viewer">viewer</option>
          </select>
          {confirming ? (
            <button type="button" className="button-danger" onClick={onRemove}>
              Remove {user.name}?
            </button>
          ) : (
            <button
              type="button"
              className="button-ghost"
              aria-label={`Remove ${user.name}`}
              onClick={() => setConfirming(true)}
            >
              Remove
            </button>
          )}
        </span>
      ) : (
        <span className={`role-badge role-${role}`}>{role}</span>
      )}
    </li>
  );
}
