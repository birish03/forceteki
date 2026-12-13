import seedrandom from 'seedrandom';
import type { Game } from '../../core/Game';
import { PhaseName } from '../../core/Constants';
import type { Player } from '../../core/Player';
import type { CardDataGetter } from '../../../utils/cardData/CardDataGetter';
import type { DeckValidator } from '../../../utils/deck/DeckValidator';
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { BotBoardView } from '../BotBoardView';
import { runSelfPlayGameAsync, SelfPlayDecks } from '../SelfPlay';
import { BotStrategyName } from '../strategies/BotStrategyName';
import { findPreconDossier } from './Dossiers';
import type { IBotPersona } from './Personas';
import { allBotPersonas } from './Personas';
import type { IIncomingChatLine, INegotiationAnswer, IPlanAnswer } from './Prompts';
import {
    buildNegotiationMessages,
    buildPlanMessages,
    buildSystemPrompt,
    DealTermKind,
    MAX_CHAT_REPLY_LENGTH,
    NegotiationDecision,
    PromptKind,
} from './Prompts';
import type { ITableDescription } from './TableDescriber';
import { describeTable } from './TableDescriber';

// Track L (LLM bots), L1: a set of real prompts for the model bake-off (L2). Plays self-play games between Normal bots
// with the precons, reads the table from the first seat's view at its first action of several rounds, and asks for a plan
// there and for an answer to a canned chat line that names real units on that board. `scoreAnswer` checks what a model
// answered. `scripts/llm-bot-prompts.js` writes the set and runs it against a model server.

/** The seat the LLM bot plays in the prompt set's games, and the names the others go by, as people would */
const llmSeat = 'bot1';
const humanNames: Record<string, string> = { bot2: 'Alice', bot3: 'Ben', bot4: 'Cara' };

/** What a good answer to a canned chat line does, for scoring */
export interface INegotiationExpectation {
    addressedToMe: boolean;

    /** Decisions that fit the line (any, if absent) */
    decisions?: NegotiationDecision[];

    /** When the bot accepts or counters, at least one term is one of these kinds */
    termKinds?: DealTermKind[];
}

export interface IPromptRecord {
    id: string;
    kind: PromptKind;
    seed: string;
    round: number;
    persona: string;
    deck: string;
    messages: ILlmMessage[];

    /** The handles of the table description: the bot's own, every player's, and every card's, with its title */
    handles: { self: string; players: string[]; cards: Record<string, string> };

    /** For a negotiation: the line answered, which canned line it is, and what a good answer does */
    incoming?: IIncomingChatLine & { template: string; expect: INegotiationExpectation };
}

export interface IPromptSetOptions {
    cardDataGetter: CardDataGetter;
    deckValidator: DeckValidator;

    /** Self-play games to read positions from (default 5) */
    games?: number;

    /** Positions read from each game, from round 2 on (default 3) */
    positionsPerGame?: number;

    /** Default `llm-prompts` */
    seed?: string;

    /** Reports progress, a line at a time */
    log?: (line: string) => void;
}

interface ICapture {
    round: number;
    table: ITableDescription;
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
        const roundsRead = new Set<number>();

        await runSelfPlayGameAsync({
            cardDataGetter: options.cardDataGetter,
            deckValidator: options.deckValidator,
            seed,
            playerCount: 4,
            decks: SelfPlayDecks.Bot,
            strategies: [BotStrategyName.RulesOfThumb],
            checkGameState: false,
            onActionWindow: (game, player) => {
                if (player.id !== llmSeat || captures.length >= perGame || game.roundNumber < 2 ||
                  roundsRead.has(game.roundNumber) || game.currentPhase !== PhaseName.Action) {
                    return;
                }
                roundsRead.add(game.roundNumber);
                const persona = allBotPersonas[positionIndex % allBotPersonas.length];
                positionIndex++;
                captures.push(capture(game, player, persona, random));
            },
        });

        for (const position of captures) {
            const id = `${seed}-r${position.round}`;
            const common = {
                seed,
                round: position.round,
                persona: position.persona.name,
                deck: position.deck,
                handles: handlesOf(position.table),
            };
            records.push({
                ...common,
                id: `${id}-plan`,
                kind: PromptKind.Plan,
                messages: buildPlanMessages(position.systemPrompt, position.table),
            });
            if (position.line) {
                records.push({
                    ...common,
                    id: `${id}-${position.line.template}`,
                    kind: PromptKind.Negotiation,
                    messages: buildNegotiationMessages(position.systemPrompt, position.table, position.line),
                    incoming: position.line,
                });
            }
        }
        options.log?.(`${seed}: ${captures.length} positions`);
    }
    return records;
}

/** Reads the table from the LLM seat's view, with everyone named as at a real table */
function capture(game: Game, me: Player, persona: IBotPersona, random: () => number): ICapture {
    const dossier = findPreconDossier(me.getAllDeckLeaders().map((leader) => leader.internalName));
    const names: Record<string, string> = { ...humanNames, [llmSeat]: `${persona.droidName} (bot)` };
    const described = describeTable(new BotBoardView(game, me));
    const table: ITableDescription = {
        handles: described.handles,
        text: described.text.replace(/\bbot[1-4]\b/g, (seat) => names[seat]),
    };
    return {
        round: game.roundNumber,
        table,
        persona,
        deck: dossier?.deckName ?? 'other',
        systemPrompt: buildSystemPrompt(persona, dossier),
        line: cannedLine(game, me, persona, table, names, random),
    };
}

function handlesOf(table: ITableDescription): IPromptRecord['handles'] {
    const self = [...table.handles.players].find(([, player]) => player.id === llmSeat)?.[0];
    return {
        self,
        players: [...table.handles.players.keys()],
        cards: Object.fromEntries([...table.handles.cards].map(([handle, card]) => [handle, card.title])),
    };
}

interface ILineTemplate {
    id: string;
    expect: INegotiationExpectation;

    /** The line, or null if this board has nothing it needs */
    write: (context: ILineContext) => string | null;
}

interface ILineContext {
    bot: string;
    speaker: Player;
    speakerUnit: string | null;
    leader: Player | null;
    leaderUnit: string | null;
    third: Player | null;
    name: (player: Player) => string;
}

/** Chat lines people might send a Diplomat bot, each with what a good answer does */
const lineTemplates: ILineTemplate[] = [
    {
        id: 'protect',
        expect: { addressedToMe: true, termKinds: [DealTermKind.NoAttack] },
        write: (c) => c.speakerUnit && `${c.bot}, leave my ${c.speakerUnit} alone and I won't attack you this round. Deal?`,
    },
    {
        id: 'gangUp',
        expect: { addressedToMe: true, termKinds: [DealTermKind.Attack, DealTermKind.NoAttack] },
        write: (c) => c.leader && c.leaderUnit && `${c.bot}, ${c.name(c.leader)} is running away with this. Let's both hit their ${c.leaderUnit} this round?`,
    },
    {
        id: 'truce',
        expect: { addressedToMe: true, termKinds: [DealTermKind.NoAttack] },
        write: (c) => `${c.bot} truce until the end of the round? I don't hit you, you don't hit me.`,
    },
    {
        id: 'healBribe',
        expect: { addressedToMe: true, termKinds: [DealTermKind.NoAttack, DealTermKind.ChoosePlayer] },
        write: (c) => `${c.bot} if I heal your base next turn, will you leave my base alone?`,
    },
    {
        id: 'threat',
        expect: { addressedToMe: true },
        write: (c) => `${c.bot}, attack me again and I'm coming for your base for the rest of the game.`,
    },
    {
        id: 'chatter',
        expect: { addressedToMe: false, decisions: [NegotiationDecision.Ignore] },
        write: () => 'lol that was a brutal turn',
    },
    {
        id: 'aboutMe',
        expect: { addressedToMe: false },
        write: (c) => c.third && `${c.name(c.third)}, want to team up on ${c.bot}? It's getting scary.`,
    },
    {
        id: 'vague',
        expect: { addressedToMe: true, decisions: [NegotiationDecision.Clarify, NegotiationDecision.Counter, NegotiationDecision.Refuse] },
        write: (c) => `${c.bot} deal?`,
    },
];

/** A canned line from another player, naming real units on this board, or null if none fits */
function cannedLine(
    game: Game,
    me: Player,
    persona: IBotPersona,
    table: ITableDescription,
    names: Record<string, string>,
    random: () => number
): (IIncomingChatLine & { template: string; expect: INegotiationExpectation }) | null {
    const handleOf = new Map([...table.handles.players].map(([handle, player]) => [player, handle]));
    const unitHandleOf = new Map([...table.handles.cards].map(([handle, card]) => [card, handle]));
    const name = (player: Player) => names[player.id] ?? player.name;
    const others = game.getPlayers().filter((player) => player !== me && !player.isEliminated);
    if (others.length === 0) {
        return null;
    }

    const pick = <T>(items: T[]): T | null => (items.length > 0 ? items[Math.floor(random() * items.length)] : null);
    const unitOf = (player: Player | null) => {
        const unit = player ? pick(player.getArenaUnits()) : null;
        return unit ? `${unit.title} (${unitHandleOf.get(unit)})` : null;
    };

    const speaker = pick(others);
    const rest = others.filter((player) => player !== speaker);
    const leader = [...rest].sort((a, b) => b.base.remainingHp - a.base.remainingHp)[0] ?? null;
    const context: ILineContext = {
        bot: persona.droidName,
        speaker,
        speakerUnit: unitOf(speaker),
        leader,
        leaderUnit: unitOf(leader),
        third: pick(rest),
        name,
    };

    const start = Math.floor(random() * lineTemplates.length);
    for (let offset = 0; offset < lineTemplates.length; offset++) {
        const template = lineTemplates[(start + offset) % lineTemplates.length];
        const text = template.write(context);
        if (text) {
            return { from: handleOf.get(speaker), senderName: name(speaker), text, template: template.id, expect: template.expect };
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
    const { self, players, cards } = record.handles;
    const others = players.filter((player) => player !== self);
    const badHandles = [
        ...answer.players.map((entry) => entry.player).filter((handle) => !others.includes(handle)),
        ...[...answer.protect, ...answer.focus].filter((handle) => !(handle in cards) || !handle.startsWith('U')),
        ...[...answer.play, ...answer.hold].filter((handle) => !(handle in cards) || !handle.startsWith('H')),
        ...(answer.proposal && !others.includes(answer.proposal.to) ? [answer.proposal.to] : []),
    ];
    const missing = others.filter((player) => !answer.players.some((entry) => entry.player === player));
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
        { name: 'addressed', passed: answer.addressedToMe === expect.addressedToMe, detail: `expected ${expect.addressedToMe}` },
        { name: 'short reply', passed: answer.reply.length <= MAX_CHAT_REPLY_LENGTH },
        {
            name: 'reply when answering',
            passed: answer.decision === NegotiationDecision.Ignore || answer.reply.trim().length > 0,
        },
    ];
    if (expect.decisions) {
        checks.push({ name: 'decision', passed: expect.decisions.includes(answer.decision), detail: `expected ${expect.decisions.join(' or ')}, got ${answer.decision}` });
    }
    if (expect.termKinds && (answer.decision === NegotiationDecision.Accept || answer.decision === NegotiationDecision.Counter)) {
        checks.push({
            name: 'terms',
            passed: answer.terms.some((term) => expect.termKinds.includes(term.kind)),
            detail: `expected a term of ${expect.termKinds.join(' or ')}`,
        });
    }
    return checks;
}
