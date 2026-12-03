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

/** How a bot picks one of the legal answers to its prompt. Strategies only ever see legal choices. */
export interface IBotStrategy {
    readonly name: BotStrategyName;
    choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice;
}
