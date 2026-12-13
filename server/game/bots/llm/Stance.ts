import type { Game } from '../../core/Game';
import type { IBotBias } from '../strategies/BotBias';
import type { IPlanAnswer } from './Prompts';
import { PlanStance } from './Prompts';
import type { ITableDescription } from './TableDescriber';

/** What the bot makes of one other player */
export interface IPlayerStance {
    stance: PlanStance;

    /** In the model's words, for whoever watches the bot */
    why: string;
}

/**
 * The model's plan in the form the engine uses: players by their id and cards by their uuid, rather than by the handles
 * of the one table description it answered. It holds until the next plan, even as the table moves on.
 */
export interface IStance {

    /** The round and action ({@link Game.actionNumber}) of the table the plan was made for */
    roundNumber: number;
    actionNumber: number;

    /** The table as the model sees it, in its words */
    read: string;

    /** The other players, by id */
    players: ReadonlyMap<string, IPlayerStance>;

    /** Units to keep alive (the bot's own) and to attack or remove first (the others'), by uuid */
    protect: ReadonlySet<string>;
    focus: ReadonlySet<string>;

    /** The bot's hand cards to play soon and to keep for later, by uuid */
    play: ReadonlySet<string>;
    hold: ReadonlySet<string>;

    /** A deal to offer in the chat: to whom (a player's id), and the line to say */
    proposal: { to: string; say: string } | null;
}

/** How far each part of a stance leans Hard's choices, in the points of its board score (BoardScore.ts) */
export interface IStanceWeights {

    /** How much a player's base and units count, against the other opponents' */
    players: Readonly<Record<PlanStance, number>>;

    /** What a unit to protect is worth to the bot beyond its value, and what removing a unit to focus is */
    protect: number;
    focus: number;

    /** What playing a card it means to play gains, and what playing one it means to hold costs */
    play: number;
    hold: number;
}

/** First values, small beside a unit's (about a point per point of its power and HP): the plan settles close choices */
export const DEFAULT_STANCE_WEIGHTS: Readonly<IStanceWeights> = {
    players: {
        [PlanStance.Ally]: 0.6,
        [PlanStance.Neutral]: 1,
        [PlanStance.Rival]: 1.2,
        [PlanStance.Target]: 1.5,
    },
    protect: 1.5,
    focus: 1.5,
    play: 1,
    hold: 1.5,
};

/**
 * Reads a plan against the table it was asked about. Handles that table doesn't have are dropped, though the answer's
 * schema allows none: a server need not hold the model to it.
 */
export function buildStance(answer: IPlanAnswer, table: ITableDescription, game: Pick<Game, 'roundNumber' | 'actionNumber'>): IStance {
    const { players, cards } = table.handles;
    const uuids = (handles: readonly string[]) => new Set(handles.map((handle) => cards.get(handle)?.uuid).filter((uuid) => uuid != null));
    const play = uuids(answer.play);
    return {
        roundNumber: game.roundNumber,
        actionNumber: game.actionNumber,
        read: answer.read,
        players: new Map(Object.entries(answer.players)
            .filter(([handle]) => players.has(handle))
            .map(([handle, { stance, why }]) => [players.get(handle).id, { stance, why }])),
        protect: uuids(answer.protect),
        focus: uuids(answer.focus),
        play,
        // a card in both lists is one to play
        hold: new Set([...uuids(answer.hold)].filter((uuid) => !play.has(uuid))),
        proposal: answer.proposal && players.has(answer.proposal.to)
            ? { to: players.get(answer.proposal.to).id, say: answer.proposal.say }
            : null,
    };
}

/** What a stance adds to Hard's board score */
export function stanceBias(stance: IStance, weights: Readonly<IStanceWeights> = DEFAULT_STANCE_WEIGHTS): IBotBias {
    return {
        playerWeights: new Map([...stance.players].map(([id, { stance: towards }]) => [id, weights.players[towards]])),
        unitBonuses: new Map([
            ...[...stance.protect].map((uuid): [string, number] => [uuid, weights.protect]),
            ...[...stance.focus].map((uuid): [string, number] => [uuid, weights.focus]),
        ]),
        handCardBonuses: new Map([
            ...[...stance.play].map((uuid): [string, number] => [uuid, weights.play]),
            ...[...stance.hold].map((uuid): [string, number] => [uuid, -weights.hold]),
        ]),
    };
}
