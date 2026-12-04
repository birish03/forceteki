import type { IBotChoice } from '../BotChoices';
import { BotChoiceKind } from '../BotChoices';
import { BotStrategyName } from './BotStrategyName';
import type { IBotDecisionContext, IBotStrategy } from './IBotStrategy';

/** After this many answers to one prompt, the bot finishes it (Done, or anything but a card) rather than click more cards */
const ANSWERS_BEFORE_FINISHING = 6;

/**
 * Track B, milestone B1: picks any legal answer at random. It plays badly on purpose; it exists to fill seats in tests
 * and to play thousands of games that look for crashes. It backs out (Cancel) only when nothing else is possible, and
 * stops toggling cards once it has answered the same prompt a few times, so it doesn't go round in circles.
 */
export class RandomStrategy implements IBotStrategy {
    public readonly name = BotStrategyName.Random;

    public choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        let candidates = choices.filter((choice) => !choice.isCancel);
        if (candidates.length === 0) {
            candidates = choices;
        }

        if (context.answersToThisPrompt >= ANSWERS_BEFORE_FINISHING) {
            const finishing = candidates.filter((choice) => choice.isDone);
            const notCards = candidates.filter((choice) => choice.kind !== BotChoiceKind.Card && choice.kind !== BotChoiceKind.DisplayCard);
            candidates = finishing.length > 0 ? finishing : notCards.length > 0 ? notCards : candidates;
        }

        return candidates[Math.floor(context.random() * candidates.length)];
    }
}
