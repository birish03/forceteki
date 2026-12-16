/** How a deck sets out to win */
export enum DeckStyle {
    Aggro = 'aggro',
    Midrange = 'midrange',
    Control = 'control',
    Ramp = 'ramp',
}

/** How to use one of a deck's leaders */
export interface ILeaderPlan {

    /** The leader's internal name */
    leader: string;

    /** How to use its leader side */
    use: string;

    /** When to deploy it, or why to keep it on its leader side */
    deploy: string;

    /** The number of resources to deploy it at, 0 to keep it on its leader side */
    deployAt: number;
}

/** Cards of a deck that work together */
export interface IDeckCombo {

    /** Their internal names */
    cards: readonly string[];
    how: string;
}

/**
 * How to play a deck (Track B, B6): its plan in a few lines, and the cards to play early, to keep in hand, to resource first
 * and to defeat on purpose, by their internal names. Written for people to read and correct, and in the same shape as the
 * plans the local model writes for any decklist, so the two can be compared. Hard reads the lists when it reads the plans
 * (option `deckPlans`): what to resource and what makes an opening hand to keep. The rest is for people, and for the
 * Diplomats.
 */
export interface IDeckPlan {

    /** The deck's name, as its decklist has it */
    deckName: string;
    leaders: readonly [ILeaderPlan, ILeaderPlan];
    style: DeckStyle;

    /** How the deck wins, in at most 60 words */
    plan: string;

    /** Cards to play in the first three rounds: an opening hand with two of them, or two other cheap cards, is kept */
    early: readonly string[];

    /** Cards worth holding rather than putting into resources */
    keep: readonly string[];

    /** Cards to put into resources first: Plot and Smuggle cards, which can be played from there, and the weakest cards */
    resourceFirst: readonly string[];

    combos: readonly IDeckCombo[];

    /** Its own units (tokens included) worth defeating on purpose, for a When Defeated ability or a cost */
    sacrifice: readonly string[];

    /** What the deck fears at the table, and how to play around it, in at most 40 words */
    dangers: string;
}
