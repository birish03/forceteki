import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import type { IBotChoice, RandomSource } from '../BotChoices';
import type { BotStrategyName } from './BotStrategyName';

/** What a strategy knows when it picks: the game and seat it plays, and how often it has answered this same prompt */
export interface IBotDecisionContext {
    game: Game;
    player: Player;
    random: RandomSource;

    /** Answers the bot has already given to this prompt (the same prompt uuid), to avoid going round in circles */
    answersToThisPrompt: number;
}

/**
 * How a strategy that thinks for a while (Hard, which plays its actions out in simulations) may spend its time: in
 * slices, letting the server get on with other lobbies between them
 */
export interface IBotThinking {

    /** Resolves once other work has had its turn: true to go on thinking, false when the bot is to stop (its seat's driver has) */
    yieldAsync(): Promise<boolean>;

    /** The time now, in milliseconds, for the strategy's thinking budget */
    now(): number;

    /**
     * Whether a player asked the bot to move now (the play test's Move now button): it stops thinking, however much of
     * its budget is left, and plays the best it has found
     */
    hurried(): boolean;
}

/** How long a strategy that thinks may think about one decision: it stops at whichever limit it reaches first */
export interface IBotThinkingBudget {

    /** Most tries (a line of play simulated) */
    maxTries: number;

    /** Most time, in milliseconds of its thinking's clock */
    maxThinkMs: number;

    /** How many of its best tries it plays on through everyone else's next action (Hard's `lookAhead`): 0 for none */
    lookAhead: number;
}

/** How a bot picks one of the legal answers to its prompt. Strategies only ever see legal choices. */
export interface IBotStrategy {
    readonly name: BotStrategyName;
    choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice;

    /**
     * For a strategy that thinks: the same answer as {@link choose}, reached in slices. The game is as it was whenever it
     * yields, so other players' messages can be handled meanwhile; null if the game moved on while it thought (its prompt
     * is gone), when there is nothing to send. A strategy without it answers at once with {@link choose}.
     */
    chooseAsync?(choices: IBotChoice[], context: IBotDecisionContext, thinking: IBotThinking): Promise<IBotChoice | null>;

    /** For a strategy that thinks: its budget for each decision from now on */
    readonly thinkingBudget?: IBotThinkingBudget;

    /** For a strategy that thinks: changes its budget for each decision from now on */
    setThinkingBudget?(budget: IBotThinkingBudget): void;
}
