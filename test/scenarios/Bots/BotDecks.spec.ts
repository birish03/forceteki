import { chooseBotDecklist, readyMadeBotDecks } from '../../../server/game/bots/BotDecks';
import { playerDecks } from '../../../server/game/bots/PlayerDecks';
import { CardPool, CardType, SwuGameFormat } from '../../../server/game/core/Constants';
import { Randomness } from '../../../server/game/core/Randomness';
import { Helpers } from '../../../server/game/core/utils/Helpers';
import { UnitTestCardDataGetter } from '../../../server/utils/cardData/UnitTestCardDataGetter';
import type { ISwuDbFormatDecklist } from '../../../server/utils/deck/DeckInterfaces';
import { DeckValidator } from '../../../server/utils/deck/DeckValidator';
import { buildTestDecklist } from '../../../server/utils/deck/TestDecklistBuilder';
import * as path from 'path';

// Bots (roadmap Track B): the deck a bot gets in a lobby
describe('Bot decks', function () {
    let deckValidator: DeckValidator;
    const cardDataGetter = new UnitTestCardDataGetter(path.join(__dirname, '../../json'));
    const twinSuns = { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited };

    /** A legal Twin Suns decklist, to stand in for a ready-made deck such as a precon */
    const readyMadeDeck = (name: string): ISwuDbFormatDecklist =>
        buildTestDecklist(deckValidator, { ...twinSuns, name, randomness: new Randomness(name) });

    const choose = (seed: string, options: { decksInUse?: string[]; readyMadeDecks?: ISwuDbFormatDecklist[] } = {}) =>
        chooseBotDecklist(deckValidator, { ...twinSuns, name: 'R2-D2\'s deck', randomness: new Randomness(seed), readyMadeDecks: [], ...options });

    beforeAll(async function () {
        deckValidator = await DeckValidator.createAsync(cardDataGetter);
    });

    describe('without a ready-made deck', function () {
        const seeds = ['a', 'b', 'c', 'd', 'e'];

        it('are legal and built around their leaders and base: no card costs the aspect penalty', function () {
            for (const seed of seeds) {
                const decklist = choose(seed);
                const deckAspects = [decklist.leader, decklist.secondleader, decklist.base]
                    .flatMap((entry) => deckValidator.getDeckbuildingCardInfo(entry.id).aspects);

                expect(deckValidator.validateSwuDbDeck(decklist, twinSuns)).toEqual({});
                expect(decklist.metadata.name).toBe('R2-D2\'s deck');
                for (const entry of decklist.deck) {
                    expect(Helpers.getPenaltyAspects(deckValidator.getDeckbuildingCardInfo(entry.id).aspects, deckAspects))
                        .withContext(`${entry.id} in deck ${seed}`)
                        .toEqual([]);
                }
            }
        });

        it('use only cards whose abilities are implemented', function () {
            for (const seed of seeds) {
                expect(deckValidator.getUnimplementedCardsInDeck(choose(seed))).toEqual([]);
            }
        });

        it('are mostly units, and mostly cards cheap enough to play in the first rounds', function () {
            const cards = seeds.flatMap((seed) => choose(seed).deck.map((entry) => deckValidator.getDeckbuildingCardInfo(entry.id)));
            const share = (condition: (card: { type: CardType; cost: number }) => boolean) => cards.filter(condition).length / cards.length;

            expect(share((card) => card.type === CardType.BasicUnit)).toBeGreaterThan(0.55);
            expect(share((card) => card.type === CardType.BasicUnit)).toBeLessThan(0.75);
            expect(share((card) => card.cost <= 3)).toBeGreaterThan(0.45);
            expect(share((card) => card.cost >= 6)).toBeLessThan(0.2);
        });

        it('are different with a different seed and the same with the same seed', function () {
            expect(choose('a')).toEqual(choose('a'));
            expect(choose('a').deck).not.toEqual(choose('b').deck);
        });
    });

    describe('in a Twin Suns lobby', function () {
        const preconNames = ['Aggressive Negotiations', 'Master and Apprentice', 'Blood Brothers', 'Against the Odds'];

        it('are the four 2026 Twin Suns precons: legal, 80 cards each, every card implemented', function () {
            expect(readyMadeBotDecks.map((decklist) => decklist.metadata.name)).toEqual(preconNames);
            for (const decklist of readyMadeBotDecks) {
                expect(deckValidator.validateSwuDbDeck(structuredClone(decklist), twinSuns)).withContext(decklist.metadata.name)
                    .toEqual({});
                expect(decklist.deck.reduce((total, entry) => total + entry.count, 0)).withContext(decklist.metadata.name)
                    .toBe(80);
                expect(deckValidator.getUnimplementedCardsInDeck(decklist)).withContext(decklist.metadata.name)
                    .toEqual([]);
            }
        });

        it('and the decks of the group\'s players, for testing bots on other decks, are too', function () {
            expect(playerDecks.length).toBe(3);
            for (const decklist of playerDecks) {
                // a lobby reads `TS26_18` as `TS26_018`, which swudb may send, but self-play takes the ids as they are
                const cardIds = [decklist.leader, decklist.secondleader, decklist.base, ...decklist.deck].map((entry) => entry.id);
                expect(cardIds.filter((id) => !(/^[A-Z0-9]+_\d{3}$/).test(id))).withContext(decklist.metadata.name)
                    .toEqual([]);
                expect(deckValidator.validateSwuDbDeck(structuredClone(decklist), twinSuns)).withContext(decklist.metadata.name)
                    .toEqual({});
                expect(decklist.deck.reduce((total, entry) => total + entry.count, 0)).withContext(decklist.metadata.name)
                    .toBe(80);
                expect(deckValidator.getUnimplementedCardsInDeck(decklist)).withContext(decklist.metadata.name)
                    .toEqual([]);
            }
        });

        it('give up to four bots four different precons', function () {
            const decksInUse: string[] = [];
            for (const seed of ['a', 'b', 'c', 'd']) {
                decksInUse.push(chooseBotDecklist(deckValidator, { ...twinSuns, name: 'R2-D2\'s deck', randomness: new Randomness(seed), decksInUse }).metadata.name);
            }

            expect([...decksInUse].sort()).toEqual([...preconNames].sort());
        });
    });

    describe('with ready-made decks', function () {
        it('play one that is legal in the format, as a copy of it', function () {
            const readyMade = readyMadeDeck('Ready-made A');

            const decklist = choose('a', { readyMadeDecks: [readyMade] });

            expect(decklist).toEqual(readyMade);
            expect(decklist).not.toBe(readyMade);
        });

        it('pass over one that is not legal in the format', function () {
            const decklist = chooseBotDecklist(deckValidator, {
                format: SwuGameFormat.Premier,
                cardPool: CardPool.Current,
                name: 'R2-D2\'s deck',
                randomness: new Randomness('a'),
                readyMadeDecks: [readyMadeDeck('Ready-made A')],
            });

            expect(decklist.metadata.name).toBe('R2-D2\'s deck');
            expect(deckValidator.validateSwuDbDeck(decklist, { format: SwuGameFormat.Premier, cardPool: CardPool.Current })).toEqual({});
        });

        it('pass over the ones other bots are playing while there is another, and share one when there is not', function () {
            const readyMadeDecks = ['Ready-made A', 'Ready-made B'].map(readyMadeDeck);

            for (const seed of ['a', 'b', 'c', 'd']) {
                expect(choose(seed, { readyMadeDecks, decksInUse: ['Ready-made A'] }).metadata.name).toBe('Ready-made B');
                expect(['Ready-made A', 'Ready-made B'])
                    .toContain(choose(seed, { readyMadeDecks, decksInUse: ['Ready-made A', 'Ready-made B'] }).metadata.name);
            }
        });
    });
});
