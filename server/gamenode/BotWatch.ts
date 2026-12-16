import type { Diplomat } from '../game/bots/llm/Diplomat';
import type { BotPersonaName } from '../game/bots/llm/Personas';
import type { PlanStance } from '../game/bots/llm/Prompts';
import { isBotStrategyName } from '../game/bots/strategies/BotStrategies';
import type { BotStrategyName } from '../game/bots/strategies/BotStrategyName';
import type { Game } from '../game/core/Game';
import type { IBotThinkingBudget } from '../game/bots/strategies/IBotStrategy';
import { parsePartialSettings } from './PartialSettings';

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

    /** What a Diplomat makes of the table (Track L): absent for any other bot, and for one with no model to ask */
    diplomat?: IDiplomatWatch;
}

/** A Diplomat's plan, as its watcher reads it */
export interface IDiplomatWatch {
    persona: BotPersonaName;

    /** Whether it is waiting for a new plan from its model */
    planning: boolean;

    /** Why its model gave no plan the last time it asked: null when it gave one */
    failure: string | null;

    /** The plan it plays by: null while it has none, and plays as Hard */
    plan: IDiplomatPlanWatch | null;

    /** The deals it has made that still hold, and those it has offered, in words */
    deals: string[];
}

export interface IDiplomatPlanWatch {

    /** The round and action of the table it was made for */
    round: number;
    action: number;
    read: string;
    players: { seatId: string; stance: PlanStance; why: string }[];

    /** Cards by their names */
    protect: string[];
    focus: string[];
    play: string[];
    hold: string[];

    /** Something it thought of saying: to one seat, or to the whole table (null) */
    proposal: { seatId: string | null; say: string } | null;
}

/** A Diplomat as its watcher sees it, with players by seat and cards by name */
export function diplomatWatch(diplomat: Diplomat, game: Game, seatOf: (playerId: string) => string): IDiplomatWatch {
    const stance = diplomat.stance;
    const names = (uuids: ReadonlySet<string>) => [...uuids].map((uuid) => game.findAnyCardInAnyList(uuid)?.title).filter((title) => title != null);
    return {
        persona: diplomat.persona.name,
        planning: diplomat.isPlanning,
        failure: diplomat.lastFailure ? `${diplomat.lastFailure.failure}: ${diplomat.lastFailure.detail}` : null,
        plan: stance && {
            round: stance.roundNumber,
            action: stance.actionNumber,
            read: stance.read,
            players: [...stance.players].map(([playerId, towards]) => ({ seatId: seatOf(playerId), ...towards })),
            protect: names(stance.protect),
            focus: names(stance.focus),
            play: names(stance.play),
            hold: names(stance.hold),
            proposal: stance.proposal && { seatId: stance.proposal.to && seatOf(stance.proposal.to), say: stance.proposal.say },
        },
        deals: diplomat.talk.dealsInWords,
    };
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
    return parsePartialSettings<IBotWatchChange>(value, ['paused'], BotWatchLimits);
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
