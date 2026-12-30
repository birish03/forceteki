import { Randomness } from '../../../../server/game/core/Randomness';
import { CardPool, SwuGameFormat } from '../../../../server/game/core/Constants';
import { colorAspects, commonBases, openBooster } from '../../../../server/limited/Boosters';
import { DraftBot } from '../../../../server/limited/DraftBot';
import type { ILimitedCard } from '../../../../server/limited/LimitedCards';
import { LimitedCardCatalogue, LimitedCardType, limitedSets } from '../../../../server/limited/LimitedCards';
import { limitedDeckSize, missingAspects } from '../../../../server/limited/LimitedDeckBuilder';
import { DraftStage, LimitedDraft } from '../../../../server/limited/LimitedDraft';
import { LimitedEvents } from '../../../../server/limited/LimitedEvents';
import { buildLimitedBotDecksAsync } from '../../../../server/limited/LimitedSelfPlay';
import { LimitedKind } from '../../../../server/limited/LimitedTable';
import { Rarity } from '../../../../server/limited/SetRarities';
import { CardArtCatalogue, CardArtChoice } from '../../../../server/utils/cardArt/CardArtCatalogue';
import { UnitTestCardDataGetter } from '../../../../server/utils/cardData/UnitTestCardDataGetter';
import { DeckValidator } from '../../../../server/utils/deck/DeckValidator';
import { SwuSetId } from '../../../../server/utils/deck/SwuSetData';

describe('Sealed and Draft', function () {
    let validator: DeckValidator;
    let catalogue: LimitedCardCatalogue;

    beforeAll(async function () {
        const cardDataGetter = new UnitTestCardDataGetter('test/json');
        validator = await DeckValidator.createAsync(cardDataGetter);
        catalogue = new LimitedCardCatalogue(cardDataGetter, validator);
    });

    /** Boosters for a table, by seat */
    function boostersFor(set: SwuSetId, cards: readonly ILimitedCard[], seats: number, randomness: Randomness) {
        return Array.from({ length: seats }, () => Array.from({ length: 3 }, () => openBooster(set, cards, randomness)));
    }

    for (const { id: set, name } of limitedSets) {
        it(`open boosters of ${name}: a leader, a base, 9 commons of every colour, 3 uncommons, a foil and a rare or legendary`, async function () {
            const cards = await catalogue.getSetAsync(set);
            const randomness = new Randomness(`boosters of ${set}`);
            for (let count = 0; count < 50; count++) {
                const booster = openBooster(set, cards, randomness);
                expect(booster.leader.type).toBe(LimitedCardType.Leader);
                expect(booster.base.type).toBe(LimitedCardType.Base);
                expect(booster.cards.length).toBe(14);

                const commons = booster.cards.slice(0, 9);
                expect(commons.every(({ rarity }) => rarity === Rarity.Common)).toBeTrue();
                expect(new Set(commons).size).toBe(9);
                for (const color of colorAspects) {
                    expect(commons.some(({ aspects }) => aspects.includes(color))).toBeTrue();
                }
                expect(booster.cards.slice(9, 12).every(({ rarity }) => rarity === Rarity.Uncommon)).toBeTrue();
                expect(booster.foilIndex).toBe(12);
                expect([Rarity.Rare, Rarity.Legendary]).toContain(booster.cards[13].rarity);
            }
        });

        it(`give bots decks of ${name} that are legal, and nearly all in their aspects`, async function () {
            const setCards = new Map((await catalogue.getSetAsync(set)).map((card) => [card.id, card]));
            for (const kind of [LimitedKind.Sealed, LimitedKind.Draft]) {
                const decks = await buildLimitedBotDecksAsync(catalogue, kind, set, `decks of ${set}`);
                expect(decks.length).toBe(8);
                for (const deck of decks) {
                    const cards = deck.deck.flatMap(({ id, count }) => Array.from({ length: count }, () => setCards.get(id)));
                    expect(cards.length).toBe(limitedDeckSize);

                    const deckAspects = [...setCards.get(deck.leader.id).aspects, ...setCards.get(deck.base.id).aspects];
                    expect(cards.filter((card) => missingAspects(card, deckAspects) > 0).length).toBeLessThan(10);
                    // last, as validating a decklist tidies it in place
                    expect(validator.validateSwuDbDeck(deck, { format: SwuGameFormat.Limited, cardPool: CardPool.Unlimited })).toEqual({});
                }
            }
        });
    }

    /** A catalogue with a Hyperspace art for every card, a Showcase for each leader, and a Prestige for every other unit */
    function artsFor(cards: readonly ILimitedCard[]): CardArtCatalogue {
        const specialOf = ({ type }: ILimitedCard) => ({ [LimitedCardType.Leader]: 'showcase', [LimitedCardType.Unit]: 'prestige' })[type];
        return CardArtCatalogue.fromJson({
            imageRoot: '/card-art',
            cards: Object.fromEntries(cards.map((card) => [card.cardId, ['hyperspace', specialOf(card)].filter((family) => family)
                .map((family) => ({ id: `${family}-${card.cardId}`, family, variantType: family }))])),
        });
    }

    it('have a Showcase leader in one booster in 4, and a Prestige foil in one in 3, where there are such arts', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const arts = artsFor(cards);
        const randomness = new Randomness('pulls');
        const boosters = Array.from({ length: 1200 }, () => openBooster(SwuSetId.HMW, cards, randomness, arts));

        const showcases = boosters.filter(({ leader }) => leader.pull).map(({ leader }) => leader);
        expect(showcases.length / boosters.length).toBeCloseTo(1 / 4, 1);
        expect(showcases[0].pull).toEqual({ family: 'showcase', art: { root: '/card-art', id: `showcase-${showcases[0].cardId}` } } as any);

        const foils = boosters.map(({ cards: opened, foilIndex }) => opened[foilIndex]);
        const prestiges = foils.filter(({ pull }) => pull);
        expect(prestiges.length / boosters.length).toBeCloseTo(1 / 3, 1);
        expect(prestiges.every(({ pull, type }) => pull.family === 'prestige' && type === LimitedCardType.Unit)).toBeTrue();
        expect(prestiges.some(({ rarity }) => rarity === Rarity.Common)).toBeTrue();
        expect(prestiges.some(({ rarity }) => rarity === Rarity.Legendary)).toBeTrue();

        const others = boosters.flatMap(({ base, cards: opened, foilIndex }) => [base, ...opened.filter((_, index) => index !== foilIndex)]);
        expect(others.some(({ pull }) => pull)).toBeFalse();
        expect(openBooster(SwuSetId.HMW, cards, randomness).leader.pull).withContext('without the arts')
            .toBeNull();
    });

    it('show a player their cards as they opened them, unless they chose the best art or a random one', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const events = new LimitedEvents(catalogue, artsFor(cards), { now: () => 0 }, { gameOf: () => null });
        const table = await events.openTableAsync({ id: 'player', name: 'Player' }, LimitedKind.Sealed, SwuSetId.HMW, 'shown');
        table.start('player');
        const shownWith = (cardArt?: CardArtChoice) => {
            events.setCardArt('player', cardArt);
            return events.getState('player');
        };
        const familyOf = ({ art }: { art?: { id: string } }) => art?.id.split('-')[0];

        const asOpened = shownWith();
        const specials = asOpened.boosters.flatMap(({ leader, cards: opened }) => [leader, ...opened]).filter(({ pull }) => pull);
        expect(specials.length).toBeGreaterThan(0);
        expect(specials.every((card) => familyOf(card) === card.pull)).toBeTrue();
        expect(asOpened.pool.cards.filter(({ art }) => art).length).toBe(specials.filter(({ type }) => type !== LimitedCardType.Leader).length);
        expect(asOpened.pool.cards.some((card) => 'roll' in card)).withContext('what the server keeps to itself')
            .toBeFalse();
        expect(shownWith(CardArtChoice.Standard)).toEqual(asOpened);

        const best = shownWith(CardArtChoice.BestAvailable);
        expect(best.version).not.toBe(asOpened.version);
        expect(best.pool.leaders.every((card) => familyOf(card) === 'showcase')).toBeTrue();
        expect(best.pool.cards.every((card) => familyOf(card) === (card.type === LimitedCardType.Unit ? 'prestige' : 'hyperspace'))).toBeTrue();
        const commonCards = best.pool.cards.filter(({ rarity }) => rarity === Rarity.Common);
        expect(commonCards.every(({ pull }) => !pull || specials.some((special) => special.pull === pull))).toBeTrue();

        const random = shownWith(CardArtChoice.Random);
        expect(new Set(random.pool.cards.map(familyOf))).toEqual(new Set([undefined, 'hyperspace', 'prestige']));
        expect(shownWith(CardArtChoice.Random)).withContext('the same ones each time')
            .toEqual(random);
    });

    it('put the special copy of a card in a deck first, with the art it was opened in', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const events = new LimitedEvents(catalogue, artsFor(cards), { now: () => 0 }, { gameOf: () => null });
        let checked = 0;
        for (let seed = 0; checked < 3; seed++) {
            expect(seed).toBeLessThan(50);
            const table = await events.openTableAsync({ id: 'player', name: 'Player' }, LimitedKind.Sealed, SwuSetId.HMW, `copies ${seed}`);
            table.start('player');
            const { pool } = events.getState('player');
            const double = pool.cards.find(({ id, pull }) => pull && pool.cards.filter((card) => card.id === id).length > 1);
            if (double) {
                const { copyArts, decklist } = table.buildDecklist('player', { leader: pool.leaders[0].id, base: pool.bases[0].id, cards: [double.id] });
                expect(decklist.deck).toEqual([{ id: double.id, count: 1 }]);
                expect(copyArts.get(double.cardId)[0]).toEqual(double.art);
                expect(copyArts.get(double.cardId)[1]).toBeNull();
                checked++;
            }
        }
    });

    it('open the same boosters from the same seed', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const open = (seed: string) => boostersFor(SwuSetId.HMW, cards, 2, new Randomness(seed));
        expect(open('one')).toEqual(open('one'));
        expect(open('one')).not.toEqual(open('two'));
    });

    it('draft the leaders first, then three boosters round the table: left, right, left', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.SOR);
        const randomness = new Randomness('passing');
        const boosters = boostersFor(SwuSetId.SOR, cards, 4, randomness);
        const everyone = [0, 1, 2, 3];
        const draft = new LimitedDraft(boosters, everyone, randomness);
        const pickFirstCards = () => everyone.forEach((seat) => expect(draft.pick(seat, draft.packFor(seat)[0].id)).toBeTrue());

        expect(draft.stage).toBe(DraftStage.Leaders);
        expect(draft.packFor(0)).toEqual(boosters[0].map(({ leader }) => leader));

        // a pick waits for everyone's
        const seat0Leaders = [...draft.packFor(0)];
        expect(draft.pick(0, seat0Leaders[0].id)).toBeTrue();
        expect(draft.packFor(0)).toEqual([]);
        expect(draft.pick(0, seat0Leaders[1].id)).withContext('a second pick from one pack')
            .toBeFalse();
        expect(draft.pickNumber).toBe(0);
        [1, 2, 3].forEach((seat) => draft.pick(seat, draft.packFor(seat)[0].id));
        expect(draft.pickNumber).toBe(1);
        expect(draft.packFor(1)).withContext('leaders go to the left')
            .toEqual(seat0Leaders.slice(1));
        pickFirstCards();
        pickFirstCards();
        everyone.forEach((seat) => expect(draft.getSeat(seat).leaders.length).toBe(3));

        for (const [round, neighbour] of [[1, 1], [2, 3], [3, 1]]) {
            expect(draft.stage).toBe(DraftStage.Cards);
            expect(draft.round).toBe(round);
            const opened = [...draft.packFor(0)];
            expect(opened.slice(0, 14)).toEqual(boosters[0][round - 1].cards);
            pickFirstCards();
            expect(draft.packFor(neighbour)).toEqual(opened.slice(1));
            while (draft.round === round && draft.stage === DraftStage.Cards) {
                everyone.filter((seat) => draft.packFor(seat).length > 0).forEach((seat) => draft.pick(seat, draft.packFor(seat)[0].id));
            }
        }
        expect(draft.stage).toBe(DraftStage.Done);

        // every card opened was taken, once
        const taken = everyone.flatMap((seat) => draft.getSeat(seat).cards.map(({ id }) => id)).sort();
        const opened = boosters.flat().flatMap(({ base, cards: rest }) => [...rest, ...(base.rarity === Rarity.Common ? [] : [base])].map(({ id }) => id))
            .sort();
        expect(taken).toEqual(opened);
    });

    it('refuse a card that is not in the pack', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.SOR);
        const randomness = new Randomness('refused');
        const draft = new LimitedDraft(boostersFor(SwuSetId.SOR, cards, 8, randomness), [0], randomness);
        const absent = cards.find((card) => !draft.packFor(0).some(({ id }) => id === card.id));
        expect(draft.pick(0, absent.id)).toBeFalse();
        expect(draft.pickNumber).toBe(0);
    });

    it('have bots draft about half their cards in their first leader\'s aspects, and the rest in their base\'s colour', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const randomness = new Randomness('shares');
        let forLeader = 0;
        let playable = 0;
        let total = 0;
        for (let table = 0; table < 4; table++) {
            const draft = new LimitedDraft(boostersFor(SwuSetId.HMW, cards, 8, randomness), [], randomness);
            for (let seat = 0; seat < 8; seat++) {
                const { leaders, cards: drafted } = draft.getSeat(seat);
                const best = Math.max(...colorAspects.map((color) => drafted.filter((card) => missingAspects(card, [...leaders[0].aspects, color]) === 0).length));
                forLeader += drafted.filter((card) => missingAspects(card, leaders[0].aspects) === 0).length;
                playable += best;
                total += drafted.length;
            }
        }
        expect(forLeader / total).toBeGreaterThan(0.35);
        expect(forLeader / total).toBeLessThan(0.65);
        expect(playable / total).toBeGreaterThan(0.6);
    });

    it('are let go of a day after their player last used them', async function () {
        const hourMs = 60 * 60 * 1000;
        let now = 0;
        const events = new LimitedEvents(catalogue, CardArtCatalogue.Empty, { now: () => now }, { gameOf: () => null });
        await events.openTableAsync({ id: 'player', name: 'Player' }, LimitedKind.Sealed, SwuSetId.HMW);
        now += 23 * hourMs;
        expect(events.getState('player')).not.toBeNull();
        now += 23 * hourMs;
        expect(events.getState('player')).withContext('used 23 hours ago').not.toBeNull();
        now += 25 * hourMs;
        expect(events.getState('player')).toBeNull();
    });

    it('have a bot settle on a second colour that is not its leader\'s, after its first cards', async function () {
        const cards = await catalogue.getSetAsync(SwuSetId.HMW);
        const leader = cards.find(({ type }) => type === LimitedCardType.Leader);
        const randomness = new Randomness('second colour');
        const bot = new DraftBot(randomness);
        const drafted: ILimitedCard[] = [];
        while (drafted.length < 5) {
            drafted.push(bot.pickCard(openBooster(SwuSetId.HMW, cards, randomness).cards, [leader], drafted));
            expect(bot.baseColor).toBeNull();
        }
        bot.pickCard(openBooster(SwuSetId.HMW, cards, randomness).cards, [leader], drafted);
        expect(bot.baseColor).not.toBeNull();
        expect(leader.aspects).not.toContain(bot.baseColor);
        expect(commonBases(cards).some(({ aspects }) => aspects.includes(bot.baseColor))).toBeTrue();
    });
});
