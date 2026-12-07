import { runSelfPlayGameAsync, SelfPlayDecks, SelfPlayOutcome } from '../../../server/game/bots/SelfPlay';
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

    it('plays a 2v2 game, bot1 and bot3 against bot2 and bot4, through setup into the action phase', async function () {
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-teams', playerCount: 4, teams: true, maxAnswers: 60, strategies: [BotStrategyName.RulesOfThumb] });

        expect(result.answers).toBe(60);
        expect(result.outcome).toBe(SelfPlayOutcome.Stalled);
        expect(result.rounds).toBeGreaterThanOrEqual(1);
        expect(result.errors).toEqual([]);
    });

    it('can deal the decks bots get in a lobby, built around their leaders', async function () {
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-bot-decks', playerCount: 4, teams: true, maxAnswers: 60, strategies: [BotStrategyName.RulesOfThumb], decks: SelfPlayDecks.Bot });

        expect(result.decks.length).toBe(4);
        expect(result.answers).toBe(60);
        expect(result.errors).toEqual([]);
    });

    it('gives each seat the strategy named for it', async function () {
        const strategies = [BotStrategyName.RulesOfThumb, BotStrategyName.Random, BotStrategyName.Random];
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-mixed', playerCount: 3, maxAnswers: 80, strategies });

        expect(result.strategies).toEqual(strategies);
        expect(result.rounds).toBeGreaterThanOrEqual(1);
        expect(result.errors).toEqual([]);
    });

    it('times each seat\'s decisions, those in its action windows apart', async function () {
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-times', playerCount: 3, maxAnswers: 80, strategies: [BotStrategyName.RulesOfThumb] });

        expect(result.decisionTimes.length).toBe(3);
        expect(result.decisionTimes.reduce((total, times) => total + times.decisions, 0)).toBe(result.answers);
        for (const times of result.decisionTimes) {
            expect(times.actionDecisions).toBeGreaterThan(0);
            expect(times.actionDecisions).toBeLessThan(times.decisions);
            expect(times.slowestMs).toBeGreaterThan(0);
            expect(times.slowestMs).toBeLessThanOrEqual(times.totalMs);
            expect(times.actionTotalMs).toBeLessThanOrEqual(times.totalMs);
        }
    });

    it('plays the same game again from the same seed', async function () {
        const first = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-replay', maxAnswers: 80 });
        const second = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: 'spec-replay', maxAnswers: 80 });

        expect(second.decks).toEqual(first.decks);
        expect(second.rounds).toBe(first.rounds);
        expect(second.answers).toBe(first.answers);
    });
});
