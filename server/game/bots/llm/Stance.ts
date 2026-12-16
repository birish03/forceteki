import type { Game } from '../../core/Game';
import type { IBotBias } from '../strategies/BotBias';
import type { IPlanAnswer, IPlanUpdateAnswer } from './Prompts';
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

    /** The table as the model sees it, in its words, or what has last changed on it */
    read: string;

    /** The other players, by id */
    players: ReadonlyMap<string, IPlayerStance>;

    /** Units to keep alive (the bot's own) and to attack or remove first (the others'), by uuid */
    protect: ReadonlySet<string>;
    focus: ReadonlySet<string>;

    /** The bot's hand cards to play soon and to keep for later, by uuid */
    play: ReadonlySet<string>;
    hold: ReadonlySet<string>;

    /** Something to say in the chat: a deal to offer a player (by id), or a word to the whole table (null) */
    proposal: { to: string | null; say: string } | null;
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
    const { players } = table.handles;
    return {
        roundNumber: game.roundNumber,
        actionNumber: game.actionNumber,
        read: answer.read,
        players: new Map(Object.entries(answer.players)
            .filter(([handle]) => players.has(handle))
            .map(([handle, { stance, why }]) => [players.get(handle).id, { stance, why }])),
        protect: uuidsOf(answer.protect, table),
        focus: uuidsOf(answer.focus, table),
        ...handPlan(uuidsOf(answer.play, table), uuidsOf(answer.hold, table)),
        proposal: proposalIn(answer, table),
    };
}

/** The plan after an update, which says only what changes in it: the rest stays as it was */
export function updateStance(stance: IStance, update: IPlanUpdateAnswer, table: ITableDescription, game: Pick<Game, 'roundNumber' | 'actionNumber'>): IStance {
    const { players } = table.handles;
    const changed = (handles: readonly string[] | null, before: ReadonlySet<string>) => (handles ? uuidsOf(handles, table) : before);
    return {
        roundNumber: game.roundNumber,
        actionNumber: game.actionNumber,
        read: update.news,
        players: new Map([
            ...stance.players,
            ...update.players.filter(({ player }) => players.has(player)).map(({ player, why, stance: towards }): [string, IPlayerStance] => [players.get(player).id, { stance: towards, why }]),
        ]),
        protect: changed(update.protect, stance.protect),
        focus: changed(update.focus, stance.focus),
        ...handPlan(changed(update.play, stance.play), changed(update.hold, stance.hold)),
        proposal: proposalIn(update, table),
    };
}

function uuidsOf(handles: readonly string[], { handles: { cards } }: ITableDescription): ReadonlySet<string> {
    return new Set(handles.map((handle) => cards.get(handle)?.uuid).filter((uuid) => uuid != null));
}

/** A card in both lists is one to play */
function handPlan(play: ReadonlySet<string>, hold: ReadonlySet<string>): Pick<IStance, 'play' | 'hold'> {
    return { play, hold: new Set([...hold].filter((uuid) => !play.has(uuid))) };
}

function proposalIn({ proposal }: Pick<IPlanAnswer, 'proposal'>, { handles: { players } }: ITableDescription): IStance['proposal'] {
    return proposal ? { to: players.get(proposal.to)?.id ?? null, say: proposal.say } : null;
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
