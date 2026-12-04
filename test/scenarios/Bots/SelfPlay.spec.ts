import { runSelfPlayGameAsync, SelfPlayOutcome } from '../../../server/game/bots/SelfPlay';
import { BotStrategyName } from '../../../server/game/bots/strategies/BotStrategyName';
import { UnitTestCardDataGetter } from '../../../server/utils/cardData/UnitTestCardDataGetter';
import { DeckValidator } from '../../../server/utils/deck/DeckValidator';
import * as path from 'path';

// Bots (roadmap Track B): whole games between bots, as `npm run bot-selfplay` plays them, but short, to check the runner
describe('Bot self-play', function () {
    let deckValidator: DeckValidator;
    const cardDataGetter = new UnitTestCardDataGetter(path.join(__dirname, '../../json'));

    beforeAll(async function () {
        deckValidator = await DeckValidator.createAsync(cardDataGetter);
    });

    for (const playerCount of [3, 4]) {
        it(`deals random legal decks to ${playerCount} bots and plays through setup into the action phase`, async function () {
            const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: `spec-${playerCount}`, playerCount, maxAnswers: 60 });

            expect(result.decks.length).toBe(playerCount);
            expect(result.answers).toBe(60);
            expect(result.outcome).toBe(SelfPlayOutcome.Stalled);
            expect(result.rounds).toBeGreaterThanOrEqual(1);
            expect(result.errors).toEqual([]);
        });
    }

    it('gives each seat the strategy named for it', async function () {
        const strategies = [BotStrategyName.RulesOfThumb, BotStrategyName.Random, BotStrategyName.Random];
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-mixed', playerCount: 3, maxAnswers: 80, strategies });

        expect(result.strategies).toEqual(strategies);
        expect(result.rounds).toBeGreaterThanOrEqual(1);
        expect(result.errors).toEqual([]);
    });

    it('plays the same game again from the same seed', async function () {
        const first = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-replay', maxAnswers: 80 });
        const second = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-replay', maxAnswers: 80 });

        expect(second.decks).toEqual(first.decks);
        expect(second.rounds).toBe(first.rounds);
        expect(second.answers).toBe(first.answers);
    });
});
