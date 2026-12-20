import { useState, type FormEvent } from 'react';
import { SUITS } from '@durok/engine';
import { MAX_NAME_LENGTH, ROOM_CODE_PATTERN } from '@durok/protocol';
import { SuitIcon } from './SuitIcon.js';

interface HomeProps {
  initialName: string;
  /** Prefilled from a `?room=CODE` invite link. */
  initialCode: string;
  busy: boolean;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
}

export function Home({ initialName, initialCode, busy, onCreate, onJoin }: HomeProps) {
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);
  const trimmed = name.trim();
  const normalisedCode = code.trim().toUpperCase();
  const codeValid = ROOM_CODE_PATTERN.test(normalisedCode);

  function join(event: FormEvent) {
    event.preventDefault();
    if (trimmed && codeValid) onJoin(normalisedCode, trimmed);
  }

  return (
    <main className="screen home">
      <header className="brand">
        <p className="brand__suits" aria-hidden="true">
          {SUITS.map((suit) => (
            <SuitIcon key={suit} suit={suit} className={`suit--${suit}`} />
          ))}
        </p>
        <h1 className="title">durok</h1>
        <p className="tagline">Durak with friends. Create a room and share the link, or join with a code.</p>
      </header>

      <section className="panel">
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button type="button" className="pill pill--primary wide" disabled={!trimmed || busy} onClick={() => onCreate(trimmed)}>
          Create room
        </button>
      </section>

      <form className="panel" onSubmit={join}>
        <div className="field">
          <label htmlFor="code">Room code</label>
          <input
            id="code"
            value={code}
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="code-input"
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <button type="submit" className="pill wide" disabled={!trimmed || !codeValid || busy}>
          Join room
        </button>
        {!trimmed && <p className="muted small">Enter your name first.</p>}
      </form>
    </main>
  );
}
