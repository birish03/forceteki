/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import { z } from 'zod';
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { LlmRole } from '../../../utils/llm/LlmClient';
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
    Ignore = 'ignore',
}

/** The longest chat line a bot sends */
export const MAX_CHAT_REPLY_LENGTH = 200;

const proposalSchema = z.object({
    to: z.string().describe('the player handle to offer a deal to'),
    say: z.string().describe(`the chat line to send them, in character, at most ${MAX_CHAT_REPLY_LENGTH} characters`),
});

export const planAnswerSchema = z.object({
    read: z.string().describe('the situation at the table, in one or two sentences'),
    players: z.array(z.object({
        player: z.string().describe('a player handle, P1 to P4 (not yourself)'),
        stance: z.enum(PlanStance),
        why: z.string().describe('one short sentence'),
    })),
    protect: z.array(z.string()).describe('handles of units (U#) to keep alive: yours or an ally\'s'),
    focus: z.array(z.string()).describe('handles of enemy units (U#) to attack or remove first'),
    play: z.array(z.string()).describe('handles of hand cards (H#) to play this turn or next'),
    hold: z.array(z.string()).describe('handles of hand cards (H#) to keep for later'),
    proposal: proposalSchema.nullable().describe('a deal worth offering now, or null'),
});

export type IPlanAnswer = z.infer<typeof planAnswerSchema>;

export const negotiationAnswerSchema = z.object({
    addressedToMe: z.boolean().describe('whether the message is to you or asks something of you'),
    understood: z.string().describe('what the message means for you, in one sentence'),
    terms: z.array(z.object({
        by: z.string().describe('who promises: a player handle P1 to P4'),
        kind: z.enum(DealTermKind),
        subject: z.string().describe('noAttack: the player or unit spared; attack: the target; choosePlayer: the player chosen'),
        until: z.enum(DealExpiry),
    })).describe('the deal\'s terms as you would agree to them: empty when there is no deal'),
    decision: z.enum(NegotiationDecision),
    reply: z.string().describe(`your chat reply in character, at most ${MAX_CHAT_REPLY_LENGTH} characters; empty to ignore`),
});

export type INegotiationAnswer = z.infer<typeof negotiationAnswerSchema>;

/** The schema names the model server is told, by what is asked */
export enum PromptKind {
    Plan = 'plan',
    Negotiation = 'negotiation',
}

export const answerSchemas = {
    [PromptKind.Plan]: planAnswerSchema,
    [PromptKind.Negotiation]: negotiationAnswerSchema,
} as const;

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
- So you win by having the most base HP when someone falls, not by eliminating players. Damage to whoever leads helps
  you; damage to someone far behind mostly helps the leader. Being the lowest base near the end is dangerous.
`.trim();

const answerRules = `
HOW TO ANSWER
- You read the table as text. Players are P1 to P4, units in play U1, U2…, leaders not deployed L1…, and your hand H1….
  Refer to them by these handles in your answers.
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

TASK: plan your next turn. Decide:
- your stance towards each other player: ally (leave them alone, help them), neutral, rival (press them when it pays),
  or target (go after them now), and why;
- which units to protect, and which enemy units to attack or remove first;
- which of your hand cards to play this turn or next, and which to hold for later;
- whether there is one deal worth offering someone in the chat right now (or null).
Keep "read" to two sentences and each "why" to one.`,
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

TASK: decide how to answer it.
- First: is it addressed to you, or does it ask something of you?
- If it offers or asks for a deal, write its terms with handles, as you would agree to them. Each term is one promise:
  noAttack (by will not attack subject: a player or one unit), attack (by will attack subject), or choosePlayer (when
  by has an effect that chooses a player or an opponent, they choose subject), and it holds until endOfPhase,
  endOfRound or nextRound.
- Decide: accept, counter (offer other terms), refuse, clarify (ask what they mean), or ignore (not for you, or nothing
  to say). Weigh it for yourself: what it costs you, what it gains you, and who it helps win.
- Write your reply in character, at most ${MAX_CHAT_REPLY_LENGTH} characters, or leave it empty to ignore.`,
        },
    ];
}
