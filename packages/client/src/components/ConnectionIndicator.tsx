import { useSocket } from '../socket/SocketContext';

const LABELS = {
  connected: 'Live',
  connecting: 'Connecting…',
  disconnected: 'Offline',
} as const;

/** A dot in the header: green while live updates flow, amber while connecting or offline. */
export function ConnectionIndicator() {
  const { status } = useSocket();
  return (
    <span className={`connection connection-${status}`} title="Live updates">
      <span className="connection-dot" aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}
