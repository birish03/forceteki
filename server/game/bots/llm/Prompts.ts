/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import { z } from 'zod';
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { LlmRole } from '../../../utils/llm/LlmClient';
import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import type { IPreconDossier } from './Dossiers';
import { preconDossiers } from './Dossiers';
import type { IBotPersona } from './Personas';
import type { ITableDescription } from './TableDescriber';

// Track L (LLM bots): what a Diplomat bot asks its model, and the shape of the answers. A first draft (L1), for the model
// bake-off (L2) to try on real positions; the strategist (L3) and table talk (L4) build on it.

/** How the bot regards another player, in its plan */
export enum PlanStance {

    /** Leave them alone, and help them where it costs little */
    Ally = 'ally',
    Neutral = 'neutral',

    /** Press them when there is a good chance */
    Rival = 'rival',

    /** Go after them now */
    Target = 'target',
}

/** What one term of a deal promises (L4 checks each kind against what happens) */
export enum DealTermKind {

    /** `by` will not attack `subject`: a player (their base and units) or one unit */
    NoAttack = 'noAttack',

    /** `by` will attack `subject`: a player or one unit */
    Attack = 'attack',

    /** When `by` has an effect that chooses a player or an opponent, they choose `subject` */
    ChoosePlayer = 'choosePlayer',
}

/** How long a term holds */
export enum DealExpiry {
    EndOfPhase = 'endOfPhase',
    EndOfRound = 'endOfRound',
    NextRound = 'nextRound',
}

/** How the bot answers a message */
export enum NegotiationDecision {
    Accept = 'accept',
    Counter = 'counter',
    Refuse = 'refuse',
    Clarify = 'clarify',

    /** Says something back, with no deal in it: to a threat, a question or banter */
    Talk = 'talk',
    Ignore = 'ignore',
}

/** Whom a chat line is said to when it is to no one player */
export const WHOLE_TABLE = 'table';

/** The most units a plan names to protect, and to focus: enough to steer the engine, too few to list the whole board */
const MAX_PLAN_UNITS = 3;

/** Most hand cards a plan may hold back. Free to hold any number, the model held all but the one it meant to play first. */
const MAX_HELD_CARDS = 2;

/** The longest chat line a bot sends */
export const MAX_CHAT_REPLY_LENGTH = 200;

/** The handles an answer may name: those of the table it is about */
export interface IAnswerHandles {

    /** The bot's own */
    self: string;

    /** Every player still in the game, the bot among them */
    players: string[];

    /** Each card's title by its handle: units in play `U1`…, leaders not deployed `L1`…, the bot's hand `H1`… */
    cards: Record<string, string>;

    /** Which of those are units the bot controls */
    ownUnits: string[];
}

/** The handles an answer about this table may name. Read them while the table is as described: a player may go out later. */
export function readAnswerHandles(me: Player, table: ITableDescription): IAnswerHandles {
    const players = [...table.handles.players].filter(([, player]) => !player.isEliminated);
    const cards = [...table.handles.cards];
    const ownUnits: Card[] = me.getArenaUnits();
    return {
        self: players.find(([, player]) => player === me)?.[0],
        players: players.map(([handle]) => handle),
        cards: Object.fromEntries(cards.map(([handle, card]) => [handle, card.title])),
        ownUnits: cards.filter(([, card]) => ownUnits.includes(card)).map(([handle]) => handle),
    };
}

// Each answer's shape is made for its table, so a server that holds the model to the schema can only let it name that
// table's players and cards, by their bare handles. The model never reads the schema: the server only constrains what it
// writes. What each field means is in the task's text.

/**
 * The shape of a plan:
 * - `players`: the stance towards each other player, and why;
 * - `protect` and `focus`: the bot's own units to keep alive, and the others' to attack or remove first. Free to name any
 *   unit, every model in the bake-off protected its enemies' too;
 * - `play` and `hold`: hand cards to play this round, and those to save on purpose though the bot could play them;
 * - `proposal`: a deal worth offering someone now, with the chat line to send.
 */
export function buildPlanAnswerSchema(handles: IAnswerHandles) {
    const others = handles.players.filter((player) => player !== handles.self);
    const otherUnits = cardHandles(handles, 'U').filter((unit) => !handles.ownUnits.includes(unit));
    const hand = cardHandles(handles, 'H');
    return z.object({
        read: z.string(),
        players: z.object(Object.fromEntries(others.map((player) => [player, z.object({ why: z.string(), stance: z.enum(PlanStance) })]))),
        protect: listOf(handles.ownUnits).max(MAX_PLAN_UNITS),
        focus: listOf(otherUnits).max(MAX_PLAN_UNITS),
        play: listOf(hand),
        hold: listOf(hand).max(MAX_HELD_CARDS),
        proposal: z.object({ to: z.enum(others), say: z.string() }).nullable(),
    });
}

export type IPlanAnswer = z.infer<ReturnType<typeof buildPlanAnswerSchema>>;

/**
 * The shape of an answer to a chat line: what it means, who says it to whom (a player, or {@link WHOLE_TABLE}), what the bot
 * decides, the terms of any deal (who promises what, about which player or unit, and until when), and the reply to send.
 * What the line means comes first, so the model has put it in words before it judges it. The server knows who sent the line,
 * but asks for `from` all the same: asked only whom it is said to, two of three models named the sender nearly every time.
 */
export function buildNegotiationAnswerSchema(handles: IAnswerHandles) {
    return z.object({
        understood: z.string(),
        from: z.enum(handles.players),
        to: z.enum([...handles.players, WHOLE_TABLE]),
        decision: z.enum(NegotiationDecision),
        terms: z.array(z.object({
            by: z.enum(handles.players),
            kind: z.enum(DealTermKind),
            subject: z.enum([...handles.players, ...cardHandles(handles, 'U')]),
            until: z.enum(DealExpiry),
        })),
        reply: z.string(),
    });
}

export type INegotiationAnswer = z.infer<ReturnType<typeof buildNegotiationAnswerSchema>>;

/** What a prompt asks for, which is also the name the model server is told for the answer's schema */
export enum PromptKind {
    Plan = 'plan',
    Negotiation = 'negotiation',
}

export function buildAnswerSchema(kind: PromptKind, handles: IAnswerHandles): z.ZodType<IPlanAnswer | INegotiationAnswer> {
    return kind === PromptKind.Plan ? buildPlanAnswerSchema(handles) : buildNegotiationAnswerSchema(handles);
}

function cardHandles(handles: IAnswerHandles, letter: string): string[] {
    return Object.keys(handles.cards).filter((handle) => handle.startsWith(letter));
}

/** A list of some of the handles: always empty when there are none to name */
function listOf(handles: string[]): z.ZodArray<z.ZodType<string>> {
    return handles.length > 0 ? z.array(z.enum(handles)) : z.array(z.string()).max(0);
}

const twinSunsRules = `
TWIN SUNS RULES THAT MATTER
- 3 or 4 players, free for all (sometimes 2v2 teams). Each player has 2 leaders, a base (27 HP for the precons) and an
  80-card deck with one copy of each card.
- Each round has an action phase, then a regroup phase (draw 2, resource a card, ready everything). In the action phase
  players take one action at a time, starting with the player with the initiative and going round the table: play a
  card, attack with a unit, use an action ability, deploy a leader, or claim a counter.
- Counters: Initiative (you act first next round), Blast (1 damage to each opponent's base), Plan (draw a card, then put
  a card from your hand on the bottom of your deck); some tables add Credit (create a Credit token) and Restore (heal 1
  from your base). Each player claims one counter a round. Claiming is your action, and then you pass for the rest of
  the phase.
- A player whose base reaches 0 HP is eliminated, and whoever dealt the last damage heals 5 from their own base. The game
  then ends when the current phase ends, and the player with the most base HP left wins (a tie shares the win).
- So you win by having the most base HP when someone falls: eliminate a player only when that leaves you on top, counting
  the 5 you heal. Damage to whoever leads helps you; damage to someone far behind mostly helps the leader. Being the
  lowest base near the end is dangerous.
`.trim();

const answerRules = `
HOW TO ANSWER
- You read the table as text. Players are P1 to P4, units in play U1, U2…, leaders not deployed L1…, and your hand H1….
  Where an answer asks for a player, a unit or a hand card, give its handle alone: "P2", "U4", "H1".
- In the chat, call players and cards by their names, as people do: nobody else sees your handles.
- You know only what is on the table, your own hand, and what people say. Never claim to know an opponent's hand.
- Deals are table talk, not rules: nobody is forced to keep one. Keep or break yours as your character would.
- The game engine plays your moves; your answers guide it. Answer with JSON only, in exactly the shape asked for.
`.trim();

/**
 * What the bot is told before every request: who it is, the rules that matter, its own deck's guide and the other
 * precons' threat notes. The same for every request of one bot, so a model server's prompt cache can keep it.
 */
export function buildSystemPrompt(persona: IBotPersona, ownDeck: IPreconDossier | undefined): string {
    const others = preconDossiers.filter((dossier) => dossier !== ownDeck);
    return [
        `You are a player in a game of Star Wars: Unlimited, in the Twin Suns format, at an online table of friends. You are a bot, and everyone knows it. ${persona.voice}`,
        twinSunsRules,
        ownDeck ? ownDeck.guide : 'YOUR DECK: not one of the four precons; read its cards on the table and in your hand.',
        `THE DECKS AT THE TABLE MAY INCLUDE THESE PRECONS\n${others.map((dossier) => `- ${dossier.threatNotes.replace(/\s*\n\s*/g, ' ')}`).join('\n')}`,
        answerRules,
    ].join('\n\n');
}

/** Asks for a plan for the bot's next turn, from the table as it is */
export function buildPlanMessages(systemPrompt: string, table: ITableDescription): ILlmMessage[] {
    return [
        { role: LlmRole.System, content: systemPrompt },
        {
            role: LlmRole.User,
            content: `${table.text}

TASK: plan your next turn. Answer with:
- read: the situation at the table, in one or two sentences;
- players: for each other player, why (one short sentence) and your stance: ally (leave them alone, help them), neutral,
  rival (press them when it pays) or target (go after them now);
- protect: your own units that matter most to keep alive, ${MAX_PLAN_UNITS} at most, and none if you have none;
- focus: the other players' units to attack or remove first, ${MAX_PLAN_UNITS} at most;
- play: every hand card you want to play this round, the most important first;
- hold: hand cards to save on purpose even though you could play them now, because they will do much more later.
  ${MAX_HELD_CARDS} at most, and usually none. A card you just can't afford yet doesn't go here;
- proposal: one deal worth offering someone in the chat right now: who to, and the line to say, in character and at most
  ${MAX_CHAT_REPLY_LENGTH} characters. Or null.`,
        },
    ];
}

/** A chat line someone at the table has just sent */
export interface IIncomingChatLine {

    /** The sender's handle, as the table description numbers them */
    from: string;
    senderName: string;
    text: string;
}

/** Asks how to answer a chat line, and for the terms of any deal in it */
export function buildNegotiationMessages(systemPrompt: string, table: ITableDescription, line: IIncomingChatLine): ILlmMessage[] {
    return [
        { role: LlmRole.System, content: systemPrompt },
        {
            role: LlmRole.User,
            content: `${table.text}

NEW MESSAGE from ${line.from} ${line.senderName}: "${line.text}"

TASK: decide how to answer it. Answer with:
- understood: what the line means for you, in one sentence;
- from and to: who says the line, and the player they say it to: you, or someone else even when it is about you, or
  "${WHOLE_TABLE}" when it is to nobody in particular;
- decision: for an offer of a deal, accept, counter (offer other terms), refuse, or clarify (ask what they mean). For a
  line with no deal in it, such as a threat or banter, talk (say something back) or ignore (say nothing). Weigh a deal
  for yourself: what it costs you, what it gains you, and who it helps win;
- terms: the deal as you agree to it or offer it, and empty when there is none. Each term is one promise, and a deal
  usually has one from each side: by (who promises), kind, subject and until (endOfPhase, endOfRound or nextRound). The
  kinds are noAttack (by will not attack subject, a player or one unit), attack (by will attack subject) and
  choosePlayer (when by has an effect that chooses a player, they choose subject). Any other promise, such as a heal or
  a card, has no term: leave it out;
- reply: your chat line, in character and at most ${MAX_CHAT_REPLY_LENGTH} characters. Empty to ignore.`,
        },
    ];
}
