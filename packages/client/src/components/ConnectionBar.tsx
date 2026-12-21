import type { ConnectionStatus } from '../state.js';

interface ConnectionBarProps {
  status: ConnectionStatus;
  attempt: number;
  onRetry: () => void;
  onLeave: () => void;
}

const LABELS: Record<ConnectionStatus, string> = {
  idle: 'Offline',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Connection lost. Reconnecting…',
  unreachable: "Can't reach the game.",
  replaced: 'This seat is open in another tab or device.',
};

export function ConnectionBar({ status, attempt, onRetry, onLeave }: ConnectionBarProps) {
  if (status === 'idle') return null;
  return (
    <div className={`connection connection--${status}`} role="status">
      <span className="connection__dot" aria-hidden="true" />
      <span className="connection__label">
        {LABELS[status]}
        {status === 'reconnecting' && attempt > 1 && ` (attempt ${attempt})`}
      </span>
      {(status === 'reconnecting' || status === 'unreachable') && (
        <button type="button" className="small-button" onClick={onRetry}>
          {status === 'unreachable' ? 'Retry' : 'Retry now'}
        </button>
      )}
      {status === 'replaced' && (
        <button type="button" className="small-button" onClick={onRetry}>
          Use this tab
        </button>
      )}
      {/* Leave is offered in every state but a healthy connection (the screens have their own). */}
      {status !== 'connected' && (
        <button type="button" className="small-button" onClick={onLeave}>
          Leave
        </button>
      )}
    </div>
  );
}
