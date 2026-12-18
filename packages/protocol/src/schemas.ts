import { z } from 'zod';
import {
  ACTION_ERROR_CODES,
  MAX_ATTACK_CARDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RANKS,
  SUITS,
  resolveRules,
  validateRules,
  type Action,
  type Card,
  type GameResult,
  type PlayerView,
  type RulesConfig,
} from '@durok/engine';

// ---------------------------------------------------------------------------
// Engine types

export const PlayerIdSchema = z.string().min(1).max(64);

export const CardSchema = z.object({
  suit: z.enum(SUITS),
  rank: z.literal(RANKS),
}) satisfies z.ZodType<Card>;

export const ActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('attack'), card: CardSchema }),
  z.strictObject({ type: z.literal('defend'), card: CardSchema, target: z.number().int().min(0) }),
  z.strictObject({ type: z.literal('transfer'), card: CardSchema }),
  z.strictObject({ type: z.literal('take') }),
  z.strictObject({ type: z.literal('pass') }),
]) satisfies z.ZodType<Action>;

const rulesShape = {
  throwIn: z.boolean(),
  transfer: z.boolean(),
  players: z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS),
  deckSize: z.union([z.literal(36), z.literal(52)]),
  maxAttackCards: z.number().int().min(1).max(MAX_ATTACK_CARDS),
};

/** A complete rules config, checked with the engine's own `validateRules`. */
export const RulesConfigSchema = z.strictObject(rulesShape).superRefine((rules, ctx) => {
  for (const message of validateRules(rules)) ctx.addIssue({ code: 'custom', message });
}) satisfies z.ZodType<RulesConfig>;

/** Room settings from a client: any omitted rule takes the engine default. Outputs a full RulesConfig. */
export const RoomSettingsSchema = z
  .strictObject(rulesShape)
  .partial()
  .transform((partial) => {
    const defined = Object.entries(partial).filter(([, value]) => value !== undefined);
    return resolveRules(Object.fromEntries(defined) as Partial<RulesConfig>);
  })
  .pipe(RulesConfigSchema);

export const GameResultSchema = z.object({
  durak: PlayerIdSchema.nullable(),
  finishOrder: z.array(PlayerIdSchema).readonly(),
}) satisfies z.ZodType<GameResult>;

export const PlayerViewSchema = z.object({
  you: PlayerIdSchema,
  hand: z.array(CardSchema).readonly(),
  players: z
    .array(z.object({ id: PlayerIdSchema, handCount: z.number().int().min(0), out: z.boolean() }))
    .readonly(),
  rules: RulesConfigSchema,
  deckCount: z.number().int().min(0),
  trumpCard: CardSchema.nullable(),
  trumpSuit: z.enum(SUITS),
  discardCount: z.number().int().min(0),
  table: z.array(z.object({ attack: CardSchema, defense: CardSchema.nullable() })).readonly(),
  attacker: PlayerIdSchema,
  defender: PlayerIdSchema,
  passed: z.array(PlayerIdSchema).readonly(),
  taking: z.boolean(),
  result: GameResultSchema.nullable(),
  bout: z.number().int().min(1),
}) satisfies z.ZodType<PlayerView>;

/** A partial rules change. The server merges it into the current settings and checks the result with `RulesConfigSchema`. */
export const RulesPatchSchema = z.strictObject(rulesShape).partial();

// ---------------------------------------------------------------------------
// Rooms

export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;

/** Room codes are case-insensitive; they are normalised to upper case. */
export const RoomCodeSchema = z.string().trim().toUpperCase().regex(ROOM_CODE_PATTERN, 'Invalid room code');

export const MAX_NAME_LENGTH = 24;
export const PlayerNameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);

/** Secret handed to a player on joining; presenting it again reclaims the seat after a dropped connection. */
export const PlayerTokenSchema = z.string().min(16).max(128);

export const RoomPlayerSchema = z.object({
  id: PlayerIdSchema,
  name: PlayerNameSchema,
  ready: z.boolean(),
  connected: z.boolean(),
});

export const RoomStatusSchema = z.enum(['lobby', 'playing', 'finished']);

export const RoomStateSchema = z.object({
  code: RoomCodeSchema,
  /** The receiving client's own player id. */
  you: PlayerIdSchema,
  hostId: PlayerIdSchema,
  settings: RulesConfigSchema,
  /** Seating order. */
  players: z.array(RoomPlayerSchema),
  status: RoomStatusSchema,
});

export const ROOM_ERROR_CODES = [
  'invalid_message',
  'room_not_found',
  'room_full',
  'already_in_room',
  'not_in_room',
  'not_host',
  'not_enough_players',
  'players_not_ready',
  'game_in_progress',
  'game_not_started',
  'name_taken',
  'invalid_token',
  'invalid_settings',
  'rate_limited',
  'message_too_large',
  'internal_error',
] as const;

export const ErrorCodeSchema = z.enum([...ROOM_ERROR_CODES, ...ACTION_ERROR_CODES]);

// ---------------------------------------------------------------------------
// HTTP: rooms are created with `POST /rooms`, then joined over a WebSocket.

/** Body of `POST /rooms`; omitted rules take the server's room defaults. */
export const CreateRoomRequestSchema = z.strictObject({ settings: RulesPatchSchema.optional() });
export const CreateRoomResponseSchema = z.object({ code: RoomCodeSchema });

// ---------------------------------------------------------------------------
// Client -> server

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join_room'), code: RoomCodeSchema, name: PlayerNameSchema }),
  /** Reclaims a seat with the token from an earlier `session` message. */
  z.strictObject({ type: z.literal('rejoin_room'), code: RoomCodeSchema, token: PlayerTokenSchema }),
  /** Host only, outside a game. */
  z.strictObject({ type: z.literal('update_settings'), settings: RulesPatchSchema }),
  z.strictObject({ type: z.literal('set_ready'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('start_game') }),
  z.strictObject({ type: z.literal('game_action'), action: ActionSchema }),
  z.strictObject({ type: z.literal('leave_room') }),
]);

// ---------------------------------------------------------------------------
// Server -> client

export const ServerMessageSchema = z.discriminatedUnion('type', [
  /** Sent to a socket once it holds a seat. Store the token to rejoin later. */
  z.object({ type: z.literal('session'), code: RoomCodeSchema, playerId: PlayerIdSchema, token: PlayerTokenSchema }),
  z.object({ type: z.literal('room_state'), room: RoomStateSchema }),
  z.object({ type: z.literal('game_view'), view: PlayerViewSchema, legalActions: z.array(ActionSchema).readonly() }),
  z.object({ type: z.literal('error'), code: ErrorCodeSchema, message: z.string() }),
  z.object({ type: z.literal('game_over'), result: GameResultSchema }),
]);
