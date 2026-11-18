import {
  type ClientToServerEvents,
  type ServerToClientEvents,
  UNAUTHENTICATED,
} from '@kanban/shared';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { UNAUTHORIZED_EVENT } from '../auth/storage';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type SocketFactory = (token: string) => AppSocket;
export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

/**
 * Same origin, path /socket.io (proxied to the API). Created without connecting; the
 * provider connects it once mounted. Socket.IO reconnects on its own after a drop.
 */
const createSocket: SocketFactory = (token) =>
  io({
    path: '/socket.io',
    auth: { token },
    transports: ['websocket'],
    autoConnect: false,
  });

interface SocketContextValue {
  socket: AppSocket | null;
  status: ConnectionStatus;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  status: 'connecting',
});

/** How sockets are created. Tests provide a fake factory through this context. */
export const SocketFactoryContext = createContext<SocketFactory>(createSocket);

/**
 * One socket per logged-in session, shared by every page. Render it with `key={token}` so
 * a different user gets a fresh socket and status.
 */
export function SocketProvider({
  token,
  children,
}: {
  token: string;
  children: ReactNode;
}) {
  const factory = useContext(SocketFactoryContext);
  const socket = useMemo(() => factory(token), [factory, token]);
  // null until the first connection event; until then the socket's own flag decides.
  const [status, setStatus] = useState<ConnectionStatus | null>(null);

  useEffect(() => {
    const onConnect = () => setStatus('connected');
    const onDisconnect = () => setStatus('disconnected');
    const onError = (error: Error) => {
      setStatus('disconnected');
      if (error.message === UNAUTHENTICATED) {
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      }
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onError);
    socket.connect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
      socket.disconnect();
    };
  }, [socket]);

  const value = useMemo(
    () => ({ socket, status: status ?? (socket.connected ? 'connected' : 'connecting') }),
    [socket, status],
  );
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
