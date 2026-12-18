import {
  applyAction,
  createGame,
  legalActions,
  mulberry32,
  randomInt,
  type Action,
  type GameState,
  type RulesConfig,
} from '../src/index.js';

const WEIGHTS: Record<Action['type'], number> = { defend: 6, transfer: 2, attack: 3, pass: 2, take: 1 };

export interface SimulationHooks {
  /** Called with the initial state and after every applied action. */
  onState?: (state: GameState) => void;
}

/** Plays a seeded random game to completion (or until `maxSteps`) and returns the final state and step count. */
export function playRandomGame(
  rules: RulesConfig,
  seed: number,
  hooks: SimulationHooks = {},
  maxSteps = 20_000,
): { state: GameState; steps: number } {
  const rng = mulberry32(seed);
  const ids = Array.from({ length: rules.players }, (_, i) => `p${i}`);
  let state = createGame({ playerIds: ids, rules, rng });
  hooks.onState?.(state);
  let steps = 0;
  while (!state.result && steps < maxSteps) {
    const options = ids.flatMap((id) => legalActions(state, id).map((action) => ({ id, action })));
    if (options.length === 0) throw new Error(`deadlock at step ${steps}`);
    const total = options.reduce((sum, o) => sum + WEIGHTS[o.action.type], 0);
    let pick = rng() * total;
    let choice = options[randomInt(rng, options.length)] as (typeof options)[number];
    for (const o of options) {
      pick -= WEIGHTS[o.action.type];
      if (pick < 0) {
        choice = o;
        break;
      }
    }
    const result = applyAction(state, choice.id, choice.action);
    if (!result.ok) throw new Error(`legal action rejected: ${result.error.message}`);
    state = result.state;
    steps++;
    hooks.onState?.(state);
  }
  return { state, steps };
}
