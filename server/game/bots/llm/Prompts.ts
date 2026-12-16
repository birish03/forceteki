/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import { z } from 'zod';
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { LlmRole } from '../../../utils/llm/LlmClient';
import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import { DealExpiry, DealTermKind } from './Deals';
import { GiftKind } from '../Deeds';
import type { IPreconDossier } from './Dossiers';
import { findPreconDossier, preconDossiers } from './Dossiers';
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

/** How the bot answers a message */
export enum NegotiationDecision {
    Accept = 'accept',
    Counter = 'counter',
    Refuse = 'refuse',
    Clarify = 'clarify',

    /** Says something back, with no deal in it: to a threat, a question or banter */
    Talk = 'talk',
    Ignore = 'ignore',

    /** Takes it that the other side ends a deal the two have: allowed only when they have one */
    CallOff = 'callOff',
}

/** The decisions a bot may take on any line */
export const usualDecisions: readonly NegotiationDecision[] =
    Object.values(NegotiationDecision).filter((decision) => decision !== NegotiationDecision.CallOff);

/** What a term's `gift` is when it gives nothing */
export const NO_GIFT = 'none';

/** The most promises in one deal */
const MAX_TERMS = 4;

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
 * - `proposal`: a deal worth offering now to one of `proposalTo`, or something to say to the whole table, with the chat line
 *   to send and the deal's terms. Only asked for when there is someone to make a deal with. It may speak of no gift but
 *   `gifts`: those someone has a card for.
 */
export function buildPlanAnswerSchema(handles: IAnswerHandles, proposalTo: readonly string[] = [], gifts: readonly GiftKind[] = Object.values(GiftKind)) {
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
        ...(proposalTo.length > 0 && {
            proposal: z.object({
                to: z.enum([...proposalTo, WHOLE_TABLE]),
                say: z.string(),
                terms: buildTermsSchema(handles, [handles.self, ...proposalTo], gifts),
            }).nullable(),
        }),
    });
}

export type IPlanAnswer = z.infer<ReturnType<typeof buildPlanAnswerSchema>>;

/**
 * The shape of an update of the bot's plan: only what changes in it. `players` has a line for each player the bot now sees
 * differently, and each list is the whole new one, or null where the plan's stands.
 */
export function buildPlanUpdateSchema(handles: IAnswerHandles, proposalTo: readonly string[] = [], gifts: readonly GiftKind[] = Object.values(GiftKind)) {
    const { shape } = buildPlanAnswerSchema(handles, proposalTo, gifts);
    const others = handles.players.filter((player) => player !== handles.self);
    return z.object({
        news: z.string(),
        players: z.array(z.object({ player: z.enum(others), why: z.string(), stance: z.enum(PlanStance) })).max(others.length),
        protect: shape.protect.nullable(),
        focus: shape.focus.nullable(),
        play: shape.play.nullable(),
        hold: shape.hold.nullable(),
        ...(shape.proposal && { proposal: shape.proposal }),
    });
}

export type IPlanUpdateAnswer = z.infer<ReturnType<typeof buildPlanUpdateSchema>>;

/** A deal's terms: who (one of `parties`) promises what, about which player or unit, on what condition and until when */
function buildTermsSchema(handles: IAnswerHandles, parties: readonly string[], gifts: readonly GiftKind[] = Object.values(GiftKind)) {
    const kinds = Object.values(DealTermKind).filter((kind) => kind !== DealTermKind.Give || gifts.length > 0);
    return z.array(z.object({
        by: z.enum(parties),
        kind: z.enum(kinds),
        subject: z.enum([...handles.players, ...cardHandles(handles, 'U'), ...cardHandles(handles, 'L')]),
        gift: z.enum([...gifts, NO_GIFT]),
        afterGift: z.boolean(),
        until: z.enum(DealExpiry),
    })).max(MAX_TERMS);
}

/** One term as an answer writes it, with handles */
export type ITermAnswer = z.infer<ReturnType<typeof buildTermsSchema>>[number];

/** Who is at either end of a negotiation, and what the bot may decide */
export interface INegotiationLimits {

    /** The sender's handle: only they and the bot can promise anything. Without it, anyone at the table can. */
    from?: string;

    /** Default {@link usualDecisions} */
    decisions?: readonly NegotiationDecision[];
}

/**
 * The shape of an answer to a chat line: what it means, who says it to whom (a player, or {@link WHOLE_TABLE}), what the bot
 * decides, the terms of any deal (who promises what, about which player or unit, and until when), and the reply to send.
 * What the line means comes first, so the model has put it in words before it judges it. The server knows who sent the line,
 * but asks for `from` all the same: asked only whom it is said to, two of three models named the sender nearly every time.
 */
export function buildNegotiationAnswerSchema(handles: IAnswerHandles, { from, decisions = usualDecisions }: INegotiationLimits = {}) {
    return z.object({
        understood: z.string(),
        from: z.enum(handles.players),
        to: z.enum([...handles.players, WHOLE_TABLE]),
        decision: z.enum(decisions),
        terms: buildTermsSchema(handles, from ? [handles.self, from] : handles.players),
        reply: z.string(),
    });
}

export type INegotiationAnswer = z.infer<ReturnType<typeof buildNegotiationAnswerSchema>>;

/** The shape of a line the bot says of its own accord: empty when it would rather say nothing */
export const remarkAnswerSchema = z.object({ say: z.string() });

/** What a prompt asks for, which is also the name the model server is told for the answer's schema */
export enum PromptKind {
    Plan = 'plan',

    /** What changes in the last plan */
    Update = 'update',
    Negotiation = 'negotiation',

    /** Something to say about what has just happened */
    Remark = 'remark',
}

/** The shape of an answer to one of the prompt set's prompts, where every other player may be offered a deal */
export function buildAnswerSchema(kind: PromptKind.Plan | PromptKind.Negotiation, handles: IAnswerHandles): z.ZodType<IPlanAnswer | INegotiationAnswer> {
    return kind === PromptKind.Plan
        ? buildPlanAnswerSchema(handles, handles.players.filter((player) => player !== handles.self))
        : buildNegotiationAnswerSchema(handles);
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
- In the chat, call players and cards by their names, as people do: nobody else sees your handles, or knows of them. A
  player's name is the one after their handle: never call them by the name, rank or title of a leader or unit they play
  ("Director", "Count"), nor by a label of your own, and say "they" of a player, never "he" or "she". When someone asks why you said something, tell them what on the table
  made you say it, and when you were wrong, say so.
- You know only what is on the table, your own hand, and what people say. Never claim to know an opponent's hand. The cards
  your deck's guide names are yours, not theirs: never tell anyone to use one, or that you have it.
- People check what you say. Say that a unit is in danger only when the engine's notes on the table show it, and ask for a
  gift, or offer one, only when the notes show a card for it.
- Deals are table talk, not rules: nobody is forced to keep one. Keep or break yours as your character would.
- The game engine plays your moves; your answers guide it, and it plays by the deals you agree to. Answer with JSON only,
  in exactly the shape asked for.
`.trim();

/** Whom a plan may propose something to, for the model */
const proposalGuide = `
- proposal: asked for only when you may offer a deal now. One thing worth saying in the chat, in character: a deal to offer
  one person, or a word to the whole table ("${WHOLE_TABLE}") about a threat everyone should deal with, promising nothing. Or
  null when there is nothing worth it. Ask only for what they can do: leave you or a unit of yours alone, attack someone,
  kill a unit that the notes say they can defeat, or give a gift they have a card for. It has to (the player you offer it
  to, or "${WHOLE_TABLE}"), say (the line, at most ${MAX_CHAT_REPLY_LENGTH} characters, naming no card in your hand) and terms (the deal you
  offer; empty when you offer none).`.trim();

/** What each task asks for. The bot is told once, before anything else, so that each question is short. */
const taskGuide = `
WHAT YOU ARE ASKED
You are shown the whole table first, and after that what has changed: what it then says of a player, a unit or a card takes
the place of what you read before, and everything else stands. Each time ends with a TASK, and you answer in its form.

PLAN: plan your next turns. Answer with:
- read: the situation at the table, in one short sentence;
- players: for each other player, why (a few words) and your stance: ally (leave them alone, help them), neutral, rival
  (press them when it pays) or target (go after them now);
- protect: your own units that matter most to keep alive, ${MAX_PLAN_UNITS} at most, and none if you have none;
- focus: the other players' units to attack or remove first, ${MAX_PLAN_UNITS} at most;
- play: every hand card you want to play this round, the most important first;
- hold: hand cards to save on purpose even though you could play them now, because they will do much more later.
  ${MAX_HELD_CARDS} at most, and usually none. A card you just can't afford yet doesn't go here;
${proposalGuide}

UPDATE: put your last plan right for the table as it is now. Stay with your target and your plan unless something has
happened that speaks against them. Answer with only what changes:
- news: what has happened that matters to you, in a few words;
- players: each player you now see differently: player, why (a few words) and your new stance. Empty when none;
- protect, focus, play and hold: the whole new list where it changes, null where it stays as it is;
- proposal: as for a PLAN.

MESSAGE: decide how to answer a line in the chat. Answer with:
- understood: what the line means for you, in a few words;
- from and to: who says the line, and the player they say it to: you, or someone else even when it is about you, or
  "${WHOLE_TABLE}" when it is to nobody in particular;
- decision: for an offer of a deal, accept (you take it as they put it, also when they have to do their part first),
  counter (you want other terms than theirs, or they ask what you want or would give, and you name it), refuse, or clarify (ask what they mean). For a line that offers you nothing,
  such as a threat ("hit me again and I come for you" is a warning, not a request) or banter, talk (say something back)
  or ignore (say nothing). When they ask how to do what you asked of them, name the card in the notes that does it, or take
  your offer back if there is none. When they end a deal you two have, callOff. Weigh a deal for yourself: what it costs
  you, what it gains you, and who it helps win. Promise only what you can do;
- terms: the deal as you agree to it or offer it, and empty when there is none. Write down only what they really offer or
  ask, and what you promise for it;
- reply: your chat line, in character, worded unlike your earlier lines in the chat, and at most ${MAX_CHAT_REPLY_LENGTH} characters.
  Don't name the cards in your hand. Empty to ignore.

REMARK: say something in the table chat about what has just happened. Answer with:
- say: your chat line, as for a MESSAGE. Don't offer or promise anything in it.

THE TERMS OF A DEAL: each is one promise, and a deal usually has one from each side. It has:
- by: who promises;
- kind: noAttack (by will not attack subject, a player or one unit, nor remove a unit of theirs with a card), attack (by
  will attack subject, a player or one unit), defeat (by will kill subject, one unit), give (by will give subject a gift)
  or choosePlayer (when by has an effect that chooses a player, they choose subject);
- subject: the player or the unit it is about (a leader not deployed yet counts as one; of several tokens of one name,
  name one for all of them). For give, who gets the gift;
- gift: for give, one of unit (a token unit), credit, shield, experience, heal or card (they draw). Else "${NO_GIFT}";
- afterGift: true on a promise that waits: it only counts once the other side's gift has come. With "if I shield you, will
  you kill it?" the kill waits (true) and the gift doesn't (false). Else false;
- until: endOfRound, nextRound (to the end of the round after it, the longest a deal may last) or endOfPhase.
Any other promise has no term: leave it out.
`.trim();

/**
 * What the bot is told before anything else: who it is, the rules that matter, its own deck's guide and the other precons'
 * threat notes, and what it will be asked. The same all game long.
 */
export function buildSystemPrompt(persona: IBotPersona, ownDeck: IPreconDossier | undefined): string {
    const others = preconDossiers.filter((dossier) => dossier !== ownDeck);
    return [
        `You are a player in a game of Star Wars: Unlimited, in the Twin Suns format, at an online table of friends. You are a bot, and everyone knows it. ${persona.voice}`,
        twinSunsRules,
        ownDeck ? ownDeck.guide : 'YOUR DECK: not one of the four precons; read its cards on the table and in your hand.',
        `THE DECKS AT THE TABLE MAY INCLUDE THESE PRECONS\n${others.map((dossier) => `- ${dossier.threatNotes.replace(/\s*\n\s*/g, ' ')}`).join('\n')}`,
        answerRules,
        taskGuide,
    ].join('\n\n');
}

/** The system prompt of the bot in `player`'s seat */
export function systemPromptFor(player: Player, persona: IBotPersona): string {
    return buildSystemPrompt(persona, findPreconDossier(player.getAllDeckLeaders().map((leader) => leader.internalName)));
}

/** What the engine has worked out about the table for the bot to think and talk about (L4), a line each */
export interface ITableNotes {

    /** The dangerous units, and who could defeat them (Threats.ts) */
    threats: readonly string[];

    /** The other units an attack could defeat now, and by whom (Threats.ts) */
    exposed: readonly string[];

    /** What each player could give another (Gifts.ts): empty when the bot has nobody to make a deal with */
    gifts: readonly string[];

    /** What the others have lately done to the bot and for it (Grudges.ts) */
    treatment: readonly string[];

    /** The deals and offers that stand, and those that were broken */
    deals: readonly string[];
}

/** Each part of the notes, with its title */
const noteTitles: Readonly<Record<keyof ITableNotes, string>> = {
    threats: 'DANGEROUS UNITS (worked out by the engine, so rely on it)',
    exposed: 'IN DANGER NOW (worked out by the engine)',
    gifts: 'GIFTS THERE ARE CARDS FOR (worked out by the engine)',
    treatment: 'WHAT THE OTHERS HAVE DONE TO YOU AND FOR YOU',
    deals: 'YOUR DEALS',
};

/** The notes in words: with `known`, those the model has read, only the parts that are different now */
export function describeNotes(notes: ITableNotes, known?: ITableNotes): string {
    return (Object.keys(noteTitles) as (keyof ITableNotes)[]).flatMap((part) => {
        const lines = notes[part];
        const isKnown = known && known[part].join('\n') === lines.join('\n');
        if (isKnown || (!known && lines.length === 0)) {
            return [];
        }
        return [`${noteTitles[part]}\n${lines.length > 0 ? lines.map((line) => `- ${line}`).join('\n') : '- None any more.'}`];
    }).join('\n\n');
}

/** The rounds a deal made now may last to, for a task that may make one */
const dealRounds = ({ round }: ITableDescription) => `In a deal, endOfRound is the end of round ${round}, and nextRound the end of round ${round + 1}.`;

/** Asks for a plan, or with `isUpdate` for what changes in the last one; `proposalTo` are those the bot may offer a deal, by handle */
export function planTask(table: ITableDescription, speaking: ISpeaking, { isUpdate = false, proposalTo = [] }: { isUpdate?: boolean; proposalTo?: readonly string[] } = {}): string {
    const task = `TASK: ${isUpdate ? 'UPDATE' : 'PLAN'}.`;
    return proposalTo.length === 0
        ? `${task} No proposal now.`
        : `${inCharacter(speaking)}\n${task} You may offer a deal now, to ${proposalTo.join(' or ')}. ${dealRounds(table)}`;
}

/** A chat line someone at the table has just sent */
export interface IIncomingChatLine {

    /** The sender's handle, as the table description numbers them */
    from: string;
    senderName: string;
    text: string;
}

export interface IMessageTaskOptions {

    /** What the engine knows of the units the line names (Threats.ts) */
    about?: readonly string[];

    /** Why the bot makes no deals with the sender, in a sentence */
    noDeals?: string;

    /** They have a deal the sender may be calling off */
    mayCallOff?: boolean;

    /** Something not to say, in a sentence */
    warning?: string;
}

/** How a bot sounds, told again where it writes a line: in a running conversation a model drifts into one flat voice */
export interface ISpeaking {

    /** {@link IBotPersona.voice} */
    voice: string;

    /** How its last chat lines began, not to begin so again: a model copies its own words */
    openings?: readonly string[];
}

function inCharacter({ voice, openings = [] }: ISpeaking): string {
    const fresh = openings.length > 0 ? ` Your last lines began ${openings.map((opening) => `"${opening}…"`).join(', ')}: use none of their phrases again.` : '';
    return `HOW YOU TALK: ${voice}${fresh} A line in the chat is one or two short sentences, ${MAX_CHAT_REPLY_LENGTH} characters at most.`;
}

/** Asks how to answer a chat line, and for the terms of any deal in it */
export function messageTask(table: ITableDescription, line: IIncomingChatLine, speaking: ISpeaking, { about = [], noDeals, mayCallOff = false, warning }: IMessageTaskOptions = {}): string {
    return [
        ...(about.length > 0 ? [`WHAT THE ENGINE KNOWS OF WHAT IT NAMES\n${about.map((fact) => `- ${fact}`).join('\n')}\n`] : []),
        `NEW MESSAGE from ${line.from} ${line.senderName}: "${line.text}"`,
        ...(noDeals ? [noDeals] : []),
        ...(warning ? [`Mind: ${warning}`] : []),
        inCharacter(speaking),
        `TASK: MESSAGE. Answer it, and if you call ${line.from} anything, call them ${line.senderName}. ${mayCallOff ? '' : 'You have no deal with them to call off. '}${dealRounds(table)}`,
    ].join('\n');
}

/** Asks for another answer to a chat line, when there is something false in the one just given */
export function secondMessageTask(senderName: string, objection: string): string {
    return `That answer can't stand, and nobody has seen it: ${objection} Answer ${senderName} again without that, in the same form, as if you had never said it.`;
}

/** Asks for a line about something that has just happened, such as a broken deal */
export function remarkTask(event: string, speaking: ISpeaking): string {
    return `JUST NOW: ${event}\n${inCharacter(speaking)}\nTASK: REMARK.`;
}

/** A question on its own: the whole table, and what is asked of it */
export function buildMessages(systemPrompt: string, table: ITableDescription, task: string, notes?: ITableNotes): ILlmMessage[] {
    return [
        { role: LlmRole.System, content: systemPrompt },
        { role: LlmRole.User, content: [table.text, notes && describeNotes(notes), task].filter((part) => !!part).join('\n\n') },
    ];
}
