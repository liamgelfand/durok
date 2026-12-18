import { beats, createDeck, sameCard, type Card, type Rank } from './cards.js';
import { randomInt, shuffle, type Rng } from './rng.js';
import { HAND_SIZE, resolveRules, validateRules, type RulesConfig } from './rules.js';
import type {
  Action,
  ActionError,
  ActionErrorCode,
  ActionResult,
  GameState,
  PlayerId,
  PlayerState,
} from './types.js';

export interface NewGameOptions {
  /** Seating order, clockwise. Length must equal `rules.players`. */
  readonly playerIds: readonly PlayerId[];
  readonly rules?: Partial<RulesConfig>;
  /** Used to shuffle the deck and, if nobody holds a trump, to pick the first attacker. */
  readonly rng?: Rng;
  /** Explicit deck order (index 0 = top, last = trump card). Replaces shuffling; must be a full deck. */
  readonly deck?: readonly Card[];
  /** Picks the first attacker when nobody holds a trump. Defaults to `rng`, else the first seat. */
  readonly pickFirstAttacker?: (candidates: readonly PlayerId[]) => PlayerId;
}

/** Shuffles, deals and determines the first attacker. Throws on an invalid setup. */
export function createGame(options: NewGameOptions): GameState {
  const rules = resolveRules(options.rules);
  const errors = validateRules(rules);
  if (errors.length > 0) throw new Error(`Invalid rules: ${errors.join('; ')}`);
  const ids = options.playerIds;
  if (ids.length !== rules.players) {
    throw new Error(`Expected ${rules.players} players, got ${ids.length}`);
  }
  if (new Set(ids).size !== ids.length) throw new Error('Player ids must be unique');

  let deck: Card[];
  if (options.deck) {
    deck = options.deck.slice();
    if (!isFullDeck(deck, rules)) throw new Error(`deck must be a full ${rules.deckSize}-card deck`);
  } else {
    if (!options.rng) throw new Error('createGame needs either rng or deck');
    deck = shuffle(createDeck(rules.deckSize), options.rng);
  }

  const trumpCard = deck[deck.length - 1] as Card;
  const hands: Card[][] = ids.map(() => []);
  for (let round = 0; round < HAND_SIZE; round++) {
    for (const hand of hands) hand.push(deck.shift() as Card);
  }
  const players: PlayerState[] = ids.map((id, i) => ({ id, hand: hands[i] as Card[] }));

  let attacker: PlayerId | undefined;
  let lowest = Infinity;
  for (const p of players) {
    for (const c of p.hand) {
      if (c.suit === trumpCard.suit && c.rank < lowest) {
        lowest = c.rank;
        attacker = p.id;
      }
    }
  }
  if (attacker === undefined) {
    if (options.pickFirstAttacker) attacker = options.pickFirstAttacker(ids);
    else if (options.rng) attacker = ids[randomInt(options.rng, ids.length)];
    else attacker = ids[0];
    if (attacker === undefined || !ids.includes(attacker)) {
      throw new Error('pickFirstAttacker returned an unknown player');
    }
  }

  const base: GameState = {
    rules,
    players,
    deck,
    trumpCard,
    trumpSuit: trumpCard.suit,
    discard: [],
    table: [],
    attacker,
    defender: attacker,
    passed: [],
    taking: false,
    out: [],
    result: null,
    bout: 1,
  };
  return { ...base, defender: nextActive(base, attacker) };
}

function isFullDeck(deck: readonly Card[], rules: RulesConfig): boolean {
  const full = createDeck(rules.deckSize);
  return deck.length === full.length && full.every((c) => deck.filter((d) => sameCard(c, d)).length === 1);
}

// ---------------------------------------------------------------------------
// Queries

export function handOf(state: GameState, id: PlayerId): readonly Card[] {
  return state.players.find((p) => p.id === id)?.hand ?? [];
}

export function isActive(state: GameState, id: PlayerId): boolean {
  return state.players.some((p) => p.id === id) && !state.out.includes(id);
}

/** The next player clockwise from `id` (exclusive) who is still in the game. */
export function nextActive(state: GameState, id: PlayerId): PlayerId {
  const n = state.players.length;
  const seat = state.players.findIndex((p) => p.id === id);
  for (let step = 1; step <= n; step++) {
    const p = state.players[(seat + step) % n] as PlayerState;
    if (p.id !== id && !state.out.includes(p.id)) return p.id;
  }
  return id;
}

function ranksOnTable(state: GameState): Set<Rank> {
  const ranks = new Set<Rank>();
  for (const pair of state.table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

function unbeatenCount(state: GameState): number {
  return state.table.filter((p) => p.defense === null).length;
}

/** No more attack cards may be added this bout: the bout cap or the defender's hand size is reached. */
export function attackLimitReached(state: GameState): boolean {
  return (
    state.table.length >= state.rules.maxAttackCards ||
    unbeatenCount(state) >= handOf(state, state.defender).length
  );
}

/** Players who may currently add cards to the attack (ignoring rank and limit checks). */
function adders(state: GameState): PlayerId[] {
  const candidates = state.rules.throwIn
    ? state.players.map((p) => p.id).filter((id) => id !== state.defender && isActive(state, id))
    : [state.attacker];
  return candidates.filter((id) => handOf(state, id).length > 0);
}

// ---------------------------------------------------------------------------
// Validation

function fail(code: ActionErrorCode, message: string): ActionError {
  return { code, message };
}

function hasCard(hand: readonly Card[], card: Card): boolean {
  return hand.some((c) => sameCard(c, card));
}

/** Returns null if the action is legal, otherwise the reason it is not. */
export function checkAction(state: GameState, playerId: PlayerId, action: Action): ActionError | null {
  if (state.result) return fail('game_over', 'The game is over');
  if (!state.players.some((p) => p.id === playerId)) return fail('unknown_player', 'Unknown player');
  if (!isActive(state, playerId)) return fail('not_your_turn', 'You are out of the game');
  const hand = handOf(state, playerId);
  const isDefender = playerId === state.defender;

  switch (action.type) {
    case 'attack': {
      if (!hasCard(hand, action.card)) return fail('card_not_in_hand', 'You do not hold that card');
      if (state.table.length === 0) {
        if (playerId !== state.attacker) return fail('not_your_turn', 'Only the attacker leads');
        return null;
      }
      if (isDefender) return fail('not_your_turn', 'The defender cannot attack');
      if (!state.rules.throwIn && playerId !== state.attacker) {
        return fail('rule_disabled', 'Throwing in is disabled; only the attacker adds cards');
      }
      if (!ranksOnTable(state).has(action.card.rank)) {
        return fail('illegal_card', 'Added cards must match a rank already on the table');
      }
      if (attackLimitReached(state)) return fail('limit_reached', 'No more cards can be added this bout');
      return null;
    }
    case 'defend': {
      if (!isDefender) return fail('not_your_turn', 'Only the defender can beat cards');
      if (state.taking) return fail('invalid_action', 'You have already chosen to take');
      if (!hasCard(hand, action.card)) return fail('card_not_in_hand', 'You do not hold that card');
      const pair = Number.isInteger(action.target) ? state.table[action.target] : undefined;
      if (!pair) return fail('invalid_action', 'No attack card at that position');
      if (pair.defense) return fail('invalid_action', 'That card is already beaten');
      if (!beats(pair.attack, action.card, state.trumpSuit)) {
        return fail('illegal_card', 'That card does not beat the attack');
      }
      return null;
    }
    case 'transfer': {
      if (!state.rules.transfer) return fail('rule_disabled', 'Transfers are disabled');
      if (!isDefender) return fail('not_your_turn', 'Only the defender can transfer');
      if (state.taking) return fail('invalid_action', 'You have already chosen to take');
      if (!hasCard(hand, action.card)) return fail('card_not_in_hand', 'You do not hold that card');
      const first = state.table[0];
      if (!first) return fail('invalid_action', 'Nothing to transfer');
      if (state.table.some((p) => p.defense)) {
        return fail('invalid_action', 'Cannot transfer once a card has been beaten');
      }
      if (action.card.rank !== first.attack.rank) {
        return fail('illegal_card', 'Transfer card must match the attacking rank');
      }
      const count = state.table.length + 1;
      if (count > state.rules.maxAttackCards) {
        return fail('limit_reached', 'Transfer would exceed the attack card limit');
      }
      if (handOf(state, nextActive(state, playerId)).length < count) {
        return fail('limit_reached', 'The next player does not hold enough cards');
      }
      return null;
    }
    case 'take': {
      if (!isDefender) return fail('not_your_turn', 'Only the defender can take');
      if (state.taking) return fail('invalid_action', 'You have already chosen to take');
      if (unbeatenCount(state) === 0) return fail('invalid_action', 'There is nothing to take');
      return null;
    }
    case 'pass': {
      if (state.table.length === 0) return fail('invalid_action', 'The bout has not started');
      if (!adders(state).includes(playerId)) return fail('not_your_turn', 'You cannot add cards');
      if (state.passed.includes(playerId)) return fail('invalid_action', 'You have already passed');
      if (attackLimitReached(state)) return fail('invalid_action', 'No more cards can be added anyway');
      return null;
    }
    default:
      return fail('invalid_action', 'Unknown action');
  }
}

/** Every action `playerId` may take right now. */
export function legalActions(state: GameState, playerId: PlayerId): Action[] {
  const hand = handOf(state, playerId);
  const candidates: Action[] = [];
  for (const card of hand) {
    candidates.push({ type: 'attack', card });
    candidates.push({ type: 'transfer', card });
    state.table.forEach((_, target) => candidates.push({ type: 'defend', card, target }));
  }
  candidates.push({ type: 'take' }, { type: 'pass' });
  return candidates.filter((a) => checkAction(state, playerId, a) === null);
}

// ---------------------------------------------------------------------------
// Transitions

function withHand(state: GameState, id: PlayerId, hand: readonly Card[]): readonly PlayerState[] {
  return state.players.map((p) => (p.id === id ? { ...p, hand } : p));
}

function removeCard(hand: readonly Card[], card: Card): Card[] {
  const i = hand.findIndex((c) => sameCard(c, card));
  return [...hand.slice(0, i), ...hand.slice(i + 1)];
}

/** Applies `action` by `playerId`. Never mutates `state`. */
export function applyAction(state: GameState, playerId: PlayerId, action: Action): ActionResult {
  const error = checkAction(state, playerId, action);
  if (error) return { ok: false, error };
  const hand = handOf(state, playerId);

  let next: GameState;
  switch (action.type) {
    case 'attack':
      next = {
        ...state,
        players: withHand(state, playerId, removeCard(hand, action.card)),
        table: [...state.table, { attack: action.card, defense: null }],
        passed: [],
      };
      break;
    case 'defend':
      next = {
        ...state,
        players: withHand(state, playerId, removeCard(hand, action.card)),
        table: state.table.map((p, i) => (i === action.target ? { ...p, defense: action.card } : p)),
        passed: [],
      };
      break;
    case 'transfer':
      next = {
        ...state,
        players: withHand(state, playerId, removeCard(hand, action.card)),
        table: [...state.table, { attack: action.card, defense: null }],
        attacker: playerId,
        defender: nextActive(state, playerId),
        passed: [],
      };
      break;
    case 'take':
      next = { ...state, taking: true, passed: [] };
      break;
    case 'pass':
      next = { ...state, passed: [...state.passed, playerId] };
      break;
  }
  return { ok: true, state: settle(next) };
}

/** Ends the bout if nothing more can happen in it. */
function settle(state: GameState): GameState {
  if (state.table.length === 0) return state;
  const doneAdding = attackLimitReached(state) || adders(state).every((id) => state.passed.includes(id));
  if (!doneAdding) return state;
  if (state.taking) return endBout(state, true);
  if (state.table.every((p) => p.defense)) return endBout(state, false);
  return state;
}

function endBout(state: GameState, pickedUp: boolean): GameState {
  const tableCards = state.table.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack]));
  const hands = new Map(state.players.map((p) => [p.id, p.hand.slice()]));
  let discard = state.discard;
  if (pickedUp) hands.get(state.defender)?.push(...tableCards);
  else discard = [...discard, ...tableCards];

  // Redraw: attacker first, then the others clockwise, the defender last.
  const n = state.players.length;
  const seat = state.players.findIndex((p) => p.id === state.attacker);
  const order: PlayerId[] = [];
  for (let step = 0; step < n; step++) {
    const id = (state.players[(seat + step) % n] as PlayerState).id;
    if (id !== state.defender && isActive(state, id)) order.push(id);
  }
  order.push(state.defender);
  const deck = state.deck.slice();
  for (const id of order) {
    const hand = hands.get(id) as Card[];
    while (hand.length < HAND_SIZE && deck.length > 0) hand.push(deck.shift() as Card);
  }

  // Once the deck is empty, anyone without cards is out.
  const out = state.out.slice();
  if (deck.length === 0) {
    for (const id of order) if (hands.get(id)?.length === 0) out.push(id);
  }

  const players = state.players.map((p) => ({ ...p, hand: hands.get(p.id) as Card[] }));
  const settled: GameState = {
    ...state,
    players,
    deck,
    discard,
    table: [],
    passed: [],
    taking: false,
    out,
    bout: state.bout + 1,
  };

  const remaining = players.filter((p) => !out.includes(p.id));
  if (remaining.length <= 1) {
    return { ...settled, result: { durak: remaining[0]?.id ?? null, finishOrder: out } };
  }

  // A successful defender attacks next; a defender who picked up is skipped.
  const attacker =
    !pickedUp && !out.includes(state.defender) ? state.defender : nextActive(settled, state.defender);
  return { ...settled, attacker, defender: nextActive(settled, attacker) };
}
