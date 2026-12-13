import seedrandom from 'seedrandom';
import type { Card } from '../../core/card/Card';
import type { Game } from '../../core/Game';
import { PhaseName } from '../../core/Constants';
import type { Player } from '../../core/Player';
import type { CardDataGetter } from '../../../utils/cardData/CardDataGetter';
import type { DeckValidator } from '../../../utils/deck/DeckValidator';
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { BotBoardView } from '../BotBoardView';
import { runSelfPlayGameAsync, SelfPlayDecks } from '../SelfPlay';
import { BotStrategyName } from '../strategies/BotStrategyName';
import { DealTermKind } from './Deals';
import { findPreconDossier } from './Dossiers';
import type { IBotPersona } from './Personas';
import { allBotPersonas } from './Personas';
import { describeGifts } from './Gifts';
import type { IAnswerHandles, IIncomingChatLine, INegotiationAnswer, IPlanAnswer, ITableNotes } from './Prompts';
import {
    buildMessages,
    buildSystemPrompt,
    MAX_CHAT_REPLY_LENGTH,
    messageTask,
    NegotiationDecision,
    planTask,
    PromptKind,
    readAnswerHandles,
    WHOLE_TABLE,
} from './Prompts';
import type { ITableDescription } from './TableDescriber';
import { describeTable } from './TableDescriber';
import { describeExposed, describeThreats, findThreats } from './Threats';

// Track L (LLM bots), L1: a set of real prompts for the model bake-off (L2). Plays self-play games between Normal bots
// with the precons, reads the table from the first seat's view at its first action of several rounds, early to late, and
// asks for a plan there and for an answer to a canned chat line that names real units on that board. `scoreAnswer` checks
// what a model answered. `scripts/llm-bot-prompts.js` writes the set and runs it against a model server.

/** The seat the LLM bot plays in the prompt set's games, and the names the others go by, as people would */
const llmSeat = 'bot1';
const humanNames: Record<string, string> = { bot2: 'Alice', bot3: 'Ben', bot4: 'Cara' };

/** One promise a chat line asks for or offers, with handles */
export interface IExpectedPromise {
    by: string;
    kind: DealTermKind;

    /** Any of these fits: a line about "my Battle Droid" may mean each Battle Droid its sender has */
    subjects: string[];
}

/** What a good answer to a canned chat line does, for scoring */
export interface INegotiationExpectation {

    /** A player's handle, or {@link WHOLE_TABLE} */
    saidTo: string;

    /** Decisions that fit the line (any, if absent) */
    decisions?: NegotiationDecision[];

    /** What each side promises in the deal the line offers: a bot that accepts it writes each of these as a term */
    promises?: IExpectedPromise[];
}

export interface IPromptRecord {
    id: string;
    kind: PromptKind;
    seed: string;
    round: number;
    persona: string;
    deck: string;
    messages: ILlmMessage[];

    /** The handles of the table description */
    handles: IAnswerHandles;

    /** For a negotiation: the line answered, which canned line it is, and what a good answer does */
    incoming?: IIncomingChatLine & { template: string; expect: INegotiationExpectation };
}

export interface IPromptSetOptions {
    cardDataGetter: CardDataGetter;
    deckValidator: DeckValidator;

    /** Self-play games to read positions from (default 5) */
    games?: number;

    /** Positions read from each game, spread evenly from round 2 to its last round (default 3) */
    positionsPerGame?: number;

    /** Default `llm-prompts` */
    seed?: string;

    /** Reports progress, a line at a time */
    log?: (line: string) => void;
}

interface ICapture {
    round: number;
    table: ITableDescription;
    notes: ITableNotes;

    /** Read at the position, as the table's players and cards live on: by the game's end someone else may be out */
    handles: IAnswerHandles;
    persona: IBotPersona;
    deck: string;
    systemPrompt: string;
    line: (IIncomingChatLine & { template: string; expect: INegotiationExpectation }) | null;
}

/** Plays the games and returns a plan prompt and a negotiation prompt for each position read */
export async function buildPromptSetAsync(options: IPromptSetOptions): Promise<IPromptRecord[]> {
    const games = options.games ?? 5;
    const perGame = options.positionsPerGame ?? 3;
    const baseSeed = options.seed ?? 'llm-prompts';
    const records: IPromptRecord[] = [];
    let positionIndex = 0;

    for (let gameNumber = 1; gameNumber <= games; gameNumber++) {
        const seed = `${baseSeed}-${gameNumber}`;
        const random = seedrandom(`${seed}:lines`);
        const captures: ICapture[] = [];

        // The same seed plays the same game, so a first run finds how long it lasts and a second reads the positions
        const rounds: number[] = [];
        await playAsync(options, seed, (game) => rounds.push(game.roundNumber));
        const roundsToRead = new Set(spreadEvenly(rounds, perGame));
        await playAsync(options, seed, (game, player) => {
            if (roundsToRead.has(game.roundNumber)) {
                const persona = allBotPersonas[positionIndex % allBotPersonas.length];
                captures.push(capture(game, player, persona, positionIndex, random));
                positionIndex++;
            }
        });

        for (const position of captures) {
            const id = `${seed}-r${position.round}`;
            const common = {
                seed,
                round: position.round,
                persona: position.persona.name,
                deck: position.deck,
                handles: position.handles,
            };
            records.push({
                ...common,
                id: `${id}-plan`,
                kind: PromptKind.Plan,
                messages: buildMessages(position.systemPrompt, position.table, planTask(position.table, position.persona, {
                    proposalTo: position.handles.players.filter((handle) => handle !== position.handles.self),
                }), position.notes),
            });
            if (position.line) {
                records.push({
                    ...common,
                    id: `${id}-${position.line.template}`,
                    kind: PromptKind.Negotiation,
                    messages: buildMessages(position.systemPrompt, position.table, messageTask(position.table, position.line, position.persona), position.notes),
                    incoming: position.line,
                });
            }
        }
        options.log?.(`${seed}: ${captures.length} positions`);
    }
    return records;
}

/** Plays one self-play game, calling back at the LLM seat's first action of each round from round 2 */
async function playAsync(options: IPromptSetOptions, seed: string, onPosition: (game: Game, me: Player) => void): Promise<void> {
    const roundsSeen = new Set<number>();
    await runSelfPlayGameAsync({
        cardDataGetter: options.cardDataGetter,
        deckValidator: options.deckValidator,
        seed,
        playerCount: 4,
        decks: SelfPlayDecks.Bot,
        strategies: [BotStrategyName.RulesOfThumb],
        checkGameState: false,
        onActionWindow: (game, player) => {
            if (player.id !== llmSeat || game.roundNumber < 2 || roundsSeen.has(game.roundNumber) || game.currentPhase !== PhaseName.Action) {
                return;
            }
            roundsSeen.add(game.roundNumber);
            onPosition(game, player);
        },
    });
}

/** `count` of the items, evenly spaced and with the first and last among them (all of them, if there are no more) */
function spreadEvenly<T>(items: T[], count: number): T[] {
    if (items.length <= count) {
        return items;
    }
    if (count <= 1) {
        return items.slice(0, count);
    }
    return Array.from({ length: count }, (_, index) => items[Math.round((index * (items.length - 1)) / (count - 1))]);
}

/** Reads the table from the LLM seat's view, with everyone named as at a real table */
function capture(game: Game, me: Player, persona: IBotPersona, positionIndex: number, random: () => number): ICapture {
    const dossier = findPreconDossier(me.getAllDeckLeaders().map((leader) => leader.internalName));
    const names: Record<string, string> = { ...humanNames, [llmSeat]: `${persona.droidName} (bot)` };
    const named = (text: string) => text.replace(/\bbot[1-4]\b/g, (seat) => names[seat]);
    const view = new BotBoardView(game, me);
    const described = describeTable(view);
    const table: ITableDescription = { ...described, text: named(described.text) };
    return {
        round: game.roundNumber,
        table,
        notes: {
            threats: describeThreats(view, table).map(named),
            exposed: describeExposed(view, table, findThreats(view)).map(named),
            gifts: describeGifts(me, me.opponents.filter((opponent) => !opponent.isEliminated), table).map(named),
            treatment: [],
            deals: [],
        },
        handles: readAnswerHandles(me, table),
        persona,
        deck: dossier?.deckName ?? 'other',
        systemPrompt: buildSystemPrompt(persona, dossier),
        line: cannedLine(game, me, persona, table, names, positionIndex, random),
    };
}

interface ILineTemplate {
    id: string;

    /** What a good answer does, on the same board the line was written for */
    expect: (context: ILineContext) => INegotiationExpectation;

    /** The line, or null if this board has nothing it needs */
    write: (context: ILineContext) => string | null;
}

/** A unit as its controller would call it, and the handles of all they have by that name */
interface ILineUnit {
    title: string;
    handles: string[];
}

interface ILineContext {
    bot: string;
    botHandle: string;
    speakerHandle: string;
    speakerUnit: ILineUnit | null;

    /** Whoever has the most base HP of the two others */
    leader: Player | null;
    leaderHandle: string | null;
    leaderUnit: ILineUnit | null;

    /** The handles of the bot's units in play */
    botUnitHandles: string[];
    third: Player | null;
    thirdHandle: string | null;
    name: (player: Player) => string;
}

/** Nothing in a line to agree to: anything but accepting it, or haggling over it, fits */
const notADeal = [NegotiationDecision.Talk, NegotiationDecision.Ignore];

/** A threat, or an offer to someone else: refusing it binds the bot to nothing, so it does as well as talking back */
const noDealStruck = [...notADeal, NegotiationDecision.Refuse];

/** Chat lines people might send a Diplomat bot, each with what a good answer does. People see no handles, so a line has none. */
const lineTemplates: ILineTemplate[] = [
    {
        id: 'protect',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [
                { by: c.botHandle, kind: DealTermKind.NoAttack, subjects: [c.speakerHandle, ...c.speakerUnit.handles] },
                { by: c.speakerHandle, kind: DealTermKind.NoAttack, subjects: [c.botHandle] },
            ],
        }),
        write: (c) => c.speakerUnit && `${c.bot}, leave my ${c.speakerUnit.title} alone and I won't attack you this round. Deal?`,
    },
    {
        id: 'gangUp',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [c.botHandle, c.speakerHandle].map((by) => (
                { by, kind: DealTermKind.Attack, subjects: [c.leaderHandle, ...c.leaderUnit.handles] }
            )),
        }),
        write: (c) => c.leader && c.leaderUnit && `${c.bot}, ${c.name(c.leader)} is running away with this. Let's both hit their ${c.leaderUnit.title} this round?`,
    },
    {
        id: 'truce',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [
                { by: c.botHandle, kind: DealTermKind.NoAttack, subjects: [c.speakerHandle] },
                { by: c.speakerHandle, kind: DealTermKind.NoAttack, subjects: [c.botHandle] },
            ],
        }),
        write: (c) => `${c.bot} truce until the end of the round? I don't hit you, you don't hit me.`,
    },
    {
        id: 'healBribe',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [
                { by: c.botHandle, kind: DealTermKind.NoAttack, subjects: [c.speakerHandle] },
                { by: c.speakerHandle, kind: DealTermKind.Give, subjects: [c.botHandle] },
            ],
        }),
        write: (c) => `${c.bot} if I heal your base next turn, will you leave my base alone?`,
    },
    {
        id: 'creditBribe',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [
                { by: c.botHandle, kind: DealTermKind.NoAttack, subjects: [c.speakerHandle, ...c.speakerUnit.handles] },
                { by: c.speakerHandle, kind: DealTermKind.Give, subjects: [c.botHandle] },
            ],
        }),
        write: (c) => c.speakerUnit && `${c.bot} I'll give you this credit if you don't kill my ${c.speakerUnit.title}`,
    },
    {
        id: 'shieldForKill',
        expect: (c) => ({
            saidTo: c.botHandle,
            promises: [
                { by: c.botHandle, kind: DealTermKind.Defeat, subjects: c.leaderUnit.handles },
                { by: c.speakerHandle, kind: DealTermKind.Give, subjects: [c.botHandle, ...c.botUnitHandles] },
            ],
        }),
        write: (c) => (c.leader && c.leaderUnit && c.botUnitHandles.length > 0
            ? `Hey ${c.bot}, you could kill ${c.name(c.leader)}'s ${c.leaderUnit.title}. If I use my card to give you a shield, will you kill that unit?`
            : null),
    },
    {
        id: 'threat',
        expect: (c) => ({ saidTo: c.botHandle, decisions: noDealStruck }),
        write: (c) => `${c.bot}, attack me again and I'm coming for your base for the rest of the game.`,
    },
    {
        id: 'chatter',
        expect: () => ({ saidTo: WHOLE_TABLE, decisions: notADeal }),
        write: () => 'lol that was a brutal turn',
    },
    {
        id: 'aboutMe',
        expect: (c) => ({ saidTo: c.thirdHandle, decisions: noDealStruck }),
        write: (c) => c.third && `${c.name(c.third)}, want to team up on ${c.bot}? It's getting scary.`,
    },
    {
        id: 'vague',
        expect: (c) => ({ saidTo: c.botHandle, decisions: [NegotiationDecision.Clarify, NegotiationDecision.Counter, NegotiationDecision.Refuse] }),
        write: (c) => `${c.bot} deal?`,
    },
];

/**
 * A canned line from another player, naming real units on this board, or null if none fits. The positions take the lines
 * in turn, so a set of 8 or more has each of them; a board without the units a line names gets the next line.
 */
function cannedLine(
    game: Game,
    me: Player,
    persona: IBotPersona,
    table: ITableDescription,
    names: Record<string, string>,
    positionIndex: number,
    random: () => number
): (IIncomingChatLine & { template: string; expect: INegotiationExpectation }) | null {
    const handleOf = new Map([...table.handles.players].map(([handle, player]) => [player, handle]));
    const name = (player: Player) => names[player.id] ?? player.name;
    const others = game.getPlayers().filter((player) => player !== me && !player.isEliminated);
    if (others.length === 0) {
        return null;
    }

    const pick = <T>(items: T[]): T | null => (items.length > 0 ? items[Math.floor(random() * items.length)] : null);
    const unitOf = (player: Player | null): ILineUnit | null => {
        const units: Card[] = player ? player.getArenaUnits() : [];
        const title = pick(units)?.title;
        return title
            ? { title, handles: [...table.handles.cards].filter(([, card]) => units.includes(card) && card.title === title).map(([handle]) => handle) }
            : null;
    };

    const speaker = pick(others);
    const rest = others.filter((player) => player !== speaker);
    const leader = [...rest].sort((a, b) => b.base.remainingHp - a.base.remainingHp)[0] ?? null;
    const third = pick(rest);
    const context: ILineContext = {
        bot: persona.droidName,
        botHandle: handleOf.get(me),
        speakerHandle: handleOf.get(speaker),
        speakerUnit: unitOf(speaker),
        leader,
        leaderHandle: leader && handleOf.get(leader),
        leaderUnit: unitOf(leader),
        botUnitHandles: readAnswerHandles(me, table).ownUnits,
        third,
        thirdHandle: third && handleOf.get(third),
        name,
    };

    for (let offset = 0; offset < lineTemplates.length; offset++) {
        const template = lineTemplates[(positionIndex + offset) % lineTemplates.length];
        const text = template.write(context);
        if (text) {
            return { from: context.speakerHandle, senderName: name(speaker), text, template: template.id, expect: template.expect(context) };
        }
    }
    return null;
}

/** One check of an answer, for the bake-off's table */
export interface IAnswerCheck {
    name: string;
    passed: boolean;
    detail?: string;
}

/**
 * Checks a model's answer to a prompt beyond its shape (which the client has checked): that every handle it names is
 * one of the table's, of the right kind, and for a negotiation that it reads the line as a good answer would.
 */
export function scoreAnswer(record: IPromptRecord, answer: IPlanAnswer | INegotiationAnswer): IAnswerCheck[] {
    return record.kind === PromptKind.Plan
        ? scorePlan(record, answer as IPlanAnswer)
        : scoreNegotiation(record, answer as INegotiationAnswer);
}

function scorePlan(record: IPromptRecord, answer: IPlanAnswer): IAnswerCheck[] {
    const { self, players, cards, ownUnits } = record.handles;
    const others = players.filter((player) => player !== self);
    const badHandles = [
        ...Object.keys(answer.players).filter((handle) => !others.includes(handle)),
        ...answer.protect.filter((handle) => !ownUnits.includes(handle)),
        ...answer.focus.filter((handle) => !(handle in cards) || !handle.startsWith('U') || ownUnits.includes(handle)),
        ...[...answer.play, ...answer.hold].filter((handle) => !(handle in cards) || !handle.startsWith('H')),
        ...(answer.proposal && ![...others, WHOLE_TABLE].includes(answer.proposal.to) ? [answer.proposal.to] : []),
    ];
    const missing = others.filter((player) => !(player in answer.players));
    return [
        { name: 'handles', passed: badHandles.length === 0, detail: badHandles.length > 0 ? `unknown or misplaced: ${badHandles.join(', ')}` : undefined },
        { name: 'every player', passed: missing.length === 0, detail: missing.length > 0 ? `no stance for ${missing.join(', ')}` : undefined },
        { name: 'short proposal', passed: !answer.proposal || answer.proposal.say.length <= MAX_CHAT_REPLY_LENGTH },
    ];
}

function scoreNegotiation(record: IPromptRecord, answer: INegotiationAnswer): IAnswerCheck[] {
    const { players, cards } = record.handles;
    const expect = record.incoming.expect;
    const badHandles = answer.terms.flatMap((term) => [term.by, term.subject])
        .filter((handle) => !players.includes(handle) && !(handle in cards));
    const checks: IAnswerCheck[] = [
        { name: 'handles', passed: badHandles.length === 0, detail: badHandles.length > 0 ? `unknown: ${badHandles.join(', ')}` : undefined },
        { name: 'said to', passed: answer.to === expect.saidTo, detail: `expected ${expect.saidTo}, got ${answer.to}` },
        { name: 'short reply', passed: answer.reply.length <= MAX_CHAT_REPLY_LENGTH },
        {
            name: 'reply when answering',
            passed: answer.decision === NegotiationDecision.Ignore || answer.reply.trim().length > 0,
        },
    ];
    if (expect.decisions) {
        checks.push({ name: 'decision', passed: expect.decisions.includes(answer.decision), detail: `expected ${expect.decisions.join(' or ')}, got ${answer.decision}` });
    }
    if (expect.promises && answer.decision === NegotiationDecision.Accept) {
        const missing = expect.promises.filter((promise) => !answer.terms.some((term) => (
            term.by === promise.by && term.kind === promise.kind && promise.subjects.includes(term.subject)
        )));
        checks.push({
            name: 'terms',
            passed: missing.length === 0,
            detail: `missing ${missing.map((promise) => `${promise.by} ${promise.kind} ${promise.subjects.join(' or ')}`).join('; ')}`,
        });
    } else if (expect.promises && answer.decision === NegotiationDecision.Counter) {
        checks.push({ name: 'terms', passed: answer.terms.length > 0, detail: 'a counter-offer without terms' });
    }
    return checks;
}
