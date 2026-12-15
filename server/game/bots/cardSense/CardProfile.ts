/* eslint-disable forceteki/no-raw-token-text -- prose for a language model and for people to read, never ability text the client renders */
import { z } from 'zod';

// Track B, B6 (reading the cards): what a card is worth beyond what the bots count without reading it. A language model
// reads each card's text once, ahead of time (`scripts/bot-read-cards.js`), and fills in a profile; the profiles are
// saved in the repo (`CardProfileData.ts`), so a bot uses them without the model, and people can read and correct them
// (`CardProfileCorrections.ts`).

/**
 * What a card's abilities are worth while it is in play, beyond what the bots count already: power, HP, and the
 * keywords Sentinel, Overwhelm, Saboteur, Grit, Raid and Restore. One-off effects (When Played, When Defeated) are
 * not counted here either: Hard sees those happen when it tries a move.
 */
export enum CardThreat {
    None = 'none',
    Minor = 'minor',
    Moderate = 'moderate',
    Major = 'major',
    Severe = 'severe',
}

/** How much another player wants it gone, when it is a unit in play (for people to read: Hard weighs {@link CardThreat}) */
export enum KillPriority {

    /** Leave it alive: defeating it helps its controller, or hurts whoever defeats it (K-2SO, Cassian's Counterpart) */
    Avoid = 'avoid',
    Normal = 'normal',
    High = 'high',

    /** Remove it at once (Rancor Keeper, once it is out) */
    Urgent = 'urgent',
}

/** How much its owner loses by putting it into resources rather than keeping it to play */
export enum KeepValue {

    /** Weak or rarely useful: a good resource */
    Resource = 'resource',
    Low = 'low',
    Medium = 'medium',
    High = 'high',

    /** A card the deck is built around, or the best answer it has: never a resource while there is another */
    Key = 'key',
}

/** When its owner is best off playing it */
export enum PlayTiming {

    /** Cheap, and better the sooner it is in play */
    Early = 'early',
    Any = 'any',

    /** Wait for a target worth it: removal, a buff for the right unit */
    OnTarget = 'on-target',

    /** Hold it for a moment: in answer to something, or for a combination */
    Reactive = 'reactive',

    /** Big, or best once the board is full: a finisher, a board wipe */
    Late = 'late',
}

/** What a card is for */
export enum CardRole {
    Attacker = 'attacker',
    Defender = 'defender',
    Engine = 'engine',
    Support = 'support',
    Removal = 'removal',
    Protection = 'protection',
    Draw = 'draw',
    Ramp = 'ramp',
    Finisher = 'finisher',
    Tokens = 'tokens',
    Disruption = 'disruption',
    Healing = 'healing',
    BaseDamage = 'base-damage',
    Sacrifice = 'sacrifice',
}

export interface ICardProfile {
    threat: CardThreat;
    kill: KillPriority;
    keep: KeepValue;
    timing: PlayTiming;
    roles: readonly CardRole[];

    /** Why, in a line, for people to read and correct */
    why: string;
}

/** The model's answer for one card: a reading of the card first, so that it thinks before it rates */
export interface ICardProfileAnswer extends ICardProfile {
    reading: string;
}

export const cardProfileAnswerSchema: z.ZodType<ICardProfileAnswer> = z.object({
    reading: z.string(),
    threat: z.enum(CardThreat),
    kill: z.enum(KillPriority),
    keep: z.enum(KeepValue),
    timing: z.enum(PlayTiming),
    roles: z.array(z.enum(CardRole)),
    why: z.string(),
});

/** The profile of a card the bots know nothing more of: nothing beyond its stats, and middling to keep */
export const NEUTRAL_CARD_PROFILE: Readonly<ICardProfile> = {
    threat: CardThreat.None,
    kill: KillPriority.Normal,
    keep: KeepValue.Medium,
    timing: PlayTiming.Any,
    roles: [],
    why: '',
};
