import { isBotStrategyName } from '../game/bots/strategies/BotStrategies';
import type { BotStrategyName } from '../game/bots/strategies/BotStrategyName';
import type { IBotThinkingBudget } from '../game/bots/strategies/IBotStrategy';

// Development only: a game of bots that one person watches as a spectator (`POST /api/start-bot-game`), seeing every
// hand and resource, with controls to pause the bots, step through their moves, and change how fast they move, how
// long Hard thinks and how far it looks ahead.

/** The range of each number the watcher may set, inclusive */
export const BotWatchLimits = {

    /** How long a bot waits before each move */
    moveDelayMs: { min: 0, max: 10000 },

    /** Hard's most time to think about one decision */
    maxThinkMs: { min: 100, max: 60000 },

    /** Hard's most tries for one decision */
    maxTries: { min: 1, max: 1000 },

    /** How many of its best tries Hard plays on through everyone else's next action */
    lookAhead: { min: 0, max: 10 },
} as const;

type BotWatchNumber = keyof typeof BotWatchLimits;

/** A change to how the bots of a watched game play, as the `setBotWatch` command sends it: each field is optional */
export interface IBotWatchChange {

    /** Whether the bots wait, rather than move: while paused, `stepBots` has one bot make the move that is due */
    paused?: boolean;
    moveDelayMs?: number;
    maxThinkMs?: number;
    maxTries?: number;
    lookAhead?: number;
}

/** One seat of a watched game: who plays it, by the seat the watcher sees it as */
export interface IBotWatchSeat {

    /** The seat's id in the watcher's state (`player-1`) */
    seatId: string;

    /** The bot's own name (the game log names it by seat) */
    name: string;
    strategy: BotStrategyName;
}

/** What the watcher is told about the bots, in their `gamestate` as `botWatch` */
export interface IBotWatchState {
    paused: boolean;
    moveDelayMs: number;

    /** Hard's budget for each decision: null when no bot thinks */
    thinkingBudget: IBotThinkingBudget | null;

    /** The seat of the bot thinking about its move now, if one is */
    thinkingSeat: string | null;
    seats: IBotWatchSeat[];
    limits: typeof BotWatchLimits;
}

/** A game of bots as `POST /api/start-bot-game` asks for one */
export interface IBotGameRequest {

    /** Each seat's strategy, in seat order: three or four seats */
    strategies: BotStrategyName[];

    /** 2v2 Twin Suns (four seats): the first and third seats against the second and fourth */
    teams: boolean;
}

/** A `setBotWatch` command's argument, or null if it is not one: an object with only known fields, each in range */
export function parseBotWatchChange(value: unknown): IBotWatchChange | null {
    if (value == null || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const change: IBotWatchChange = {};
    for (const [field, fieldValue] of Object.entries(value)) {
        if (field === 'paused') {
            if (typeof fieldValue !== 'boolean') {
                return null;
            }
            change.paused = fieldValue;
        } else if (field in BotWatchLimits) {
            const limits = BotWatchLimits[field as BotWatchNumber];
            if (!Number.isInteger(fieldValue) || fieldValue < limits.min || fieldValue > limits.max) {
                return null;
            }
            change[field as BotWatchNumber] = fieldValue;
        } else {
            return null;
        }
    }
    return Object.keys(change).length > 0 ? change : null;
}

/** A `POST /api/start-bot-game` body, or null if it is not one */
export function parseBotGameRequest(body: unknown): IBotGameRequest | null {
    if (body == null || typeof body !== 'object') {
        return null;
    }
    const { strategies, teams = false } = body as { strategies?: unknown; teams?: unknown };
    if (!Array.isArray(strategies) || strategies.length < 3 || strategies.length > 4 || !strategies.every((name) => typeof name === 'string' && isBotStrategyName(name))) {
        return null;
    }
    if (typeof teams !== 'boolean' || (teams && strategies.length !== 4)) {
        return null;
    }
    return { strategies: strategies as BotStrategyName[], teams };
}
