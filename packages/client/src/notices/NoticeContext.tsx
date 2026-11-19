import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from '../components/Icon';

interface Notice {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

interface NoticeContextValue {
  notify: (message: string, tone?: Notice['tone']) => void;
}

const NoticeContext = createContext<NoticeContextValue>({ notify: () => undefined });

const VISIBLE_MS = 5000;

/** Small messages in the corner ("Bob moved 'Fix login' after you"), gone after 5 s. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setNotices((all) => all.filter((n) => n.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: Notice['tone'] = 'info') => {
      const id = nextId.current++;
      setNotices((all) => [...all.slice(-3), { id, message, tone }]);
      setTimeout(() => dismiss(id), VISIBLE_MS);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <NoticeContext.Provider value={value}>
      {children}
      <output className="notices" aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} className={`notice notice-${n.tone}`}>
            <span>{n.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(n.id)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </output>
    </NoticeContext.Provider>
  );
}

export const useNotices = () => useContext(NoticeContext);
