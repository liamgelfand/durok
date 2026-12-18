import type { z } from 'zod';
import type { Action, Card, GameResult, PlayerView, RulesConfig } from '@durok/engine';
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ActionSchema,
  type CreateRoomRequestSchema,
  type CreateRoomResponseSchema,
  type CardSchema,
  type ErrorCodeSchema,
  type GameResultSchema,
  type PlayerViewSchema,
  type RoomPlayerSchema,
  type RoomSettingsSchema,
  type RoomStateSchema,
  type RoomStatusSchema,
  type RulesConfigSchema,
  type RulesPatchSchema,
} from './schemas.js';

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type ClientMessageType = ClientMessage['type'];
export type ServerMessageType = ServerMessage['type'];
/** Settings as a client may send them (rules optional). */
export type RoomSettingsInput = z.input<typeof RoomSettingsSchema>;
export type RoomPlayer = z.infer<typeof RoomPlayerSchema>;
export type RoomState = z.infer<typeof RoomStateSchema>;
export type RoomStatus = z.infer<typeof RoomStatusSchema>;
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export type RulesPatch = z.infer<typeof RulesPatchSchema>;
export type CreateRoomRequest = z.input<typeof CreateRoomRequestSchema>;
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;

// Compile-time guarantee that the schemas describe exactly the engine's types, so the server can send
// engine output as-is and clients receive the engine's own types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type _SchemaChecks = [
  Assert<Same<z.infer<typeof CardSchema>, Card>>,
  Assert<Same<z.infer<typeof ActionSchema>, Action>>,
  Assert<Same<z.infer<typeof RulesConfigSchema>, RulesConfig>>,
  Assert<Same<z.infer<typeof RoomSettingsSchema>, RulesConfig>>,
  Assert<Same<z.infer<typeof GameResultSchema>, GameResult>>,
  Assert<Same<z.infer<typeof PlayerViewSchema>, PlayerView>>,
];

export type ParseResult<T> = { ok: true; message: T } | { ok: false; error: string };

function parseWith<T>(schema: z.ZodType<T>, data: unknown): ParseResult<T> {
  const result = schema.safeParse(data);
  if (result.success) return { ok: true, message: result.data };
  const error = result.error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
  return { ok: false, error };
}

function decodeWith<T>(schema: z.ZodType<T>, raw: string): ParseResult<T> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Message is not valid JSON' };
  }
  return parseWith(schema, data);
}

/** Validates an already-parsed client message (normalising room codes and filling default settings). */
export const parseClientMessage = (data: unknown): ParseResult<ClientMessage> => parseWith(ClientMessageSchema, data);
export const parseServerMessage = (data: unknown): ParseResult<ServerMessage> => parseWith(ServerMessageSchema, data);

/** Parses and validates a raw JSON client message. */
export const decodeClientMessage = (raw: string): ParseResult<ClientMessage> => decodeWith(ClientMessageSchema, raw);
export const decodeServerMessage = (raw: string): ParseResult<ServerMessage> => decodeWith(ServerMessageSchema, raw);

/** Serialises a message for the wire. Typed so only well-formed messages can be sent. */
export function encodeMessage(message: z.input<typeof ClientMessageSchema> | ServerMessage): string {
  return JSON.stringify(message);
}
