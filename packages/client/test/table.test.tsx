// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyMotion, domMax } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createGame, legalActions, mulberry32, viewFor, type Action } from '@durok/engine';
import { Table } from '../src/components/Table.js';
import { cardName } from '../src/play.js';
import { card, defendingView, player } from './fixtures.js';

afterEach(cleanup);

const players = [player('p1'), player('p2', { name: 'Bob' }), player('p3', { name: 'Cleo', connected: false })];
const legal: Action[] = [
  { type: 'defend', card: card(10, 'clubs'), target: 0 },
  { type: 'defend', card: card(6, 'spades'), target: 0 },
  { type: 'transfer', card: card(9, 'diamonds') },
  { type: 'take' },
];

const handCard = (name: RegExp) => within(screen.getByLabelText(/Your hand/)).getByRole('button', { name });

describe('Table', () => {
  it('renders the board from a view', () => {
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={vi.fn()} />);
    const opponents = within(screen.getByRole('list', { name: 'Opponents' }));
    expect(opponents.getByText('Bob')).toBeTruthy();
    expect(opponents.getByLabelText('5 cards')).toBeTruthy();
    expect(opponents.getByText('Attacker')).toBeTruthy();
    expect(opponents.getByText('offline')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'King of spades, trump' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Deck, 12 cards' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: /Table/ })).getByRole('img', { name: '9 of clubs' })).toBeTruthy();
    expect(screen.getByText('Defend: beat the 9 of clubs').getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('You: Defender')).toBeTruthy();
  });

  it('enables only cards with a legal action', () => {
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={vi.fn()} />);
    expect(handCard(/^10 of clubs/).getAttribute('aria-disabled')).toBeNull();
    expect(handCard(/^6 of spades, trump/).getAttribute('aria-disabled')).toBeNull();
    expect(handCard(/^9 of diamonds/).getAttribute('aria-disabled')).toBeNull();
    expect(handCard(/^7 of hearts/).getAttribute('aria-disabled')).toBe('true');
  });

  it('dims the cards you cannot play on your turn, and sorts the hand with trumps last', () => {
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={vi.fn()} />);
    expect(handCard(/^7 of hearts/).classList.contains('card--dimmed')).toBe(true);
    expect(handCard(/^10 of clubs/).classList.contains('card--dimmed')).toBe(false);
    const order = within(screen.getByLabelText(/Your hand/))
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label')?.split(',')[0]);
    expect(order).toEqual(['10 of clubs', '9 of diamonds', '7 of hearts', '6 of spades']);
  });

  it('does not dim the hand while waiting for others', () => {
    render(<Table view={defendingView({ defender: 'p2', attacker: 'p3' })} legalActions={[]} players={players} onAction={vi.fn()} />);
    expect(handCard(/^7 of hearts/).classList.contains('card--dimmed')).toBe(false);
    expect(handCard(/^7 of hearts/).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Waiting for Bob…')).toBeTruthy();
  });

  it('places opponents by seat count', () => {
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={vi.fn()} />);
    const chips = within(screen.getByRole('list', { name: 'Opponents' })).getAllByRole('listitem');
    expect(chips.map((li) => li.classList.contains('opponent--top'))).toEqual([true, true]);
  });

  it('plays a card with a single option on tap', () => {
    const onAction = vi.fn();
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={onAction} />);
    fireEvent.click(handCard(/^10 of clubs/));
    expect(onAction).toHaveBeenCalledWith({ type: 'defend', card: card(10, 'clubs'), target: 0 });
  });

  it('transfers only through the Transfer button', () => {
    const onAction = vi.fn();
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={onAction} />);
    const transfer = screen.getByRole('button', { name: 'Transfer' }) as HTMLButtonElement;
    expect(transfer.disabled).toBe(true);
    fireEvent.click(handCard(/^9 of diamonds/));
    expect(onAction).not.toHaveBeenCalled();
    expect(transfer.disabled).toBe(false);
    fireEvent.click(transfer);
    expect(onAction).toHaveBeenCalledWith({ type: 'transfer', card: card(9, 'diamonds') });
  });

  it('picks a defend target when a card can beat several attacks', () => {
    const onAction = vi.fn();
    const view = defendingView({
      table: [
        { attack: card(9, 'clubs'), defense: null },
        { attack: card(9, 'hearts'), defense: null },
      ],
    });
    const actions: Action[] = [
      { type: 'defend', card: card(6, 'spades'), target: 0 },
      { type: 'defend', card: card(6, 'spades'), target: 1 },
      { type: 'take' },
    ];
    render(<Table view={view} legalActions={actions} players={players} onAction={onAction} />);
    fireEvent.click(handCard(/^6 of spades/));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /9 of hearts, beat it with 6 of spades/ }));
    expect(onAction).toHaveBeenCalledWith({ type: 'defend', card: card(6, 'spades'), target: 1 });
  });

  it('offers take and done when legal', () => {
    const onAction = vi.fn();
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Take' }));
    expect(onAction).toHaveBeenCalledWith({ type: 'take' });
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('renders a real engine view and enables exactly the legal leads', () => {
    const state = createGame({ playerIds: ['p1', 'p2', 'p3'], rules: { players: 3 }, rng: mulberry32(7) });
    const view = viewFor(state, state.attacker);
    const actions = legalActions(state, state.attacker);
    render(<Table view={view} legalActions={actions} players={players} onAction={vi.fn()} />);
    const buttons = within(screen.getByLabelText(/Your hand/)).getAllByRole('button') as HTMLButtonElement[];
    expect(buttons).toHaveLength(6);
    const enabled = buttons.filter((b) => b.getAttribute('aria-disabled') !== 'true').map((b) => b.getAttribute('aria-label')?.split(',')[0]);
    const leads = actions.filter((a) => a.type === 'attack').map((a) => cardName(a.card));
    expect(enabled.sort()).toEqual(leads.sort());
  });

  it('shakes an unplayable card and shows why instead of acting', () => {
    const onAction = vi.fn();
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={onAction} muted />);
    fireEvent.click(handCard(/^7 of hearts/));
    expect(onAction).not.toHaveBeenCalled();
    expect(handCard(/^7 of hearts/).classList.contains('card--shake')).toBe(true);
    expect(screen.getByRole('status').textContent).toMatch(/can't beat/);
  });

  it('shows the reason but stays silent when it is not your turn', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    render(<Table view={defendingView()} legalActions={[]} players={players} onAction={vi.fn()} />);
    vibrate.mockClear(); // the deal cue on first render
    fireEvent.click(handCard(/^7 of hearts/));
    expect(screen.getByRole('status').textContent).toBe('Not your turn yet');
    expect(vibrate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('Table entrance', () => {
  it('lets dealt hand cards animate to visible even though the table re-renders right after mounting', async () => {
    const view = defendingView();
    const ui = (v: typeof view) => (
      <LazyMotion features={domMax}>
        <Table view={v} legalActions={legal} players={players} onAction={vi.fn()} />
      </LazyMotion>
    );
    const { rerender } = render(ui(view));
    rerender(ui({ ...view })); // an effect-driven re-render: the cards are now "seen" and get no `from`
    const hand = within(screen.getByLabelText(/Your hand/)).getAllByRole('button');
    await waitFor(() => {
      for (const el of hand) expect(Number(el.style.opacity || '1')).toBe(1);
    });
  });
});

describe('Table leave', () => {
  it('asks before leaving, and can be dismissed', () => {
    const onLeave = vi.fn();
    render(<Table view={defendingView()} legalActions={legal} players={players} onAction={vi.fn()} onLeave={onLeave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
