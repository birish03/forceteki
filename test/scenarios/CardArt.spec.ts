import { boardCardArtCatalogue, boardCardArtRoot } from '../helpers/CardArtFixtures';

/**
 * The alternate art each card shows (the Twin Suns fork's alt arts, roadmap Phase 6b.2, steps 3 and 4): picked for each
 * card when its deck is loaded, or its token made, from its owner's choice, and sent with the card wherever the client
 * shows it. Purely cosmetic.
 */
describe('Card art', function() {
    integration(function(contextRef) {
        const art = (id: string) => ({ root: boardCardArtRoot, id });

        /** Every card a participant's game state shows, in any pile, with the leaders and the base */
        const cardsInState = (state: any): any[] => Object.values(state.players).flatMap((player: any) => [
            ...Object.values(player.cardPiles).flat(),
            ...player.leaders,
            player.base,
        ]);

        describe('when player1 chose Best available and player2 chose nothing', function() {
            beforeEach(async function() {
                const side = {
                    hand: ['open-fire', 'resupply'],
                    groundArena: [{ card: 'wampa', upgrades: ['experience', 'shield'] }],
                    spaceArena: ['tieln-fighter'],
                    leader: 'leia-organa#alliance-general',
                    base: 'nevarro-city',
                };
                await contextRef.setupTestAsync({
                    phase: 'action',
                    cardArtCatalogue: boardCardArtCatalogue,
                    player1: { ...side, cardArt: 'best' },
                    player2: side,
                });
            });

            it('gives player1\'s cards their finest art, and player2\'s their standard art', function() {
                const { context } = contextRef;

                expect(context.player1.findCardByName('leia-organa#alliance-general').art).toEqual(art('6481531634'));
                expect(context.player1.findCardByName('nevarro-city').art).toEqual(art('3795981604'));
                expect(context.player1.findCardByName('wampa').art).toEqual(art('0635185029'));
                expect(context.player1.findCardByName('tieln-fighter').art).toEqual(art('9510651427'));
                expect(context.player1.findCardByName('resupply').art).toEqual(art('4044247541'));

                for (const name of ['leia-organa#alliance-general', 'nevarro-city', 'wampa', 'tieln-fighter', 'resupply']) {
                    expect(context.player2.findCardByName(name).art).withContext(name)
                        .toBeUndefined();
                }
            });

            it('gives player1\'s tokens their art too', function() {
                const { context } = contextRef;
                const tokensOn = (player) => player.findCardByName('wampa').upgrades;

                expect(tokensOn(context.player1).map((token) => token.art)).toEqual([art('9570161491'), art('7622451789')]);
                expect(tokensOn(context.player2).map((token) => token.art)).toEqual([undefined, undefined]);
            });

            it('sends each card\'s art in the game state, to every participant who can see the card', function() {
                const { context } = contextRef;
                const wampa = context.player1.findCardByName('wampa');
                const openFire = context.player1.findCardByName('open-fire');

                for (const viewer of [context.player1Object, context.player2Object]) {
                    const shown = cardsInState(context.game.getState(viewer.id));

                    expect(shown.find((card) => card.uuid === wampa.uuid)?.art).toEqual(art('0635185029'));
                    expect(shown.find((card) => card.uuid === context.player2.findCardByName('wampa').uuid)?.art).toBeUndefined();
                }

                // a card in hand is shown only to its owner, with its art; the opponent learns nothing of it
                expect(cardsInState(context.game.getState(context.player1Object.id)).find((card) => card.uuid === openFire.uuid)?.art)
                    .toEqual(art('4717353445'));
                const hiddenHand = Object.values(context.game.getState(context.player2Object.id).players)
                    .flatMap((player: any) => player.cardPiles.hand)
                    .filter((card) => card.ownerId === context.player1Object.id);
                expect(hiddenHand.length).toBe(2);
                expect(hiddenHand.every((card) => card.art === undefined && card.setId === undefined)).toBeTrue();
            });
        });

        it('shows a card\'s art in a prompt that displays it, such as a search of the deck', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                cardArtCatalogue: boardCardArtCatalogue,
                player1: {
                    cardArt: 'best',
                    hand: ['prepare-for-takeoff'],
                    deck: ['tieln-fighter', 'battlefield-marine', 'wampa'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.prepareForTakeoff);

            const displayed = context.player1.currentPrompt().displayCards;
            expect(displayed.find((card) => card.cardUuid === context.tielnFighter.uuid).art).toEqual(art('9510651427'));
            expect(displayed.find((card) => card.cardUuid === context.wampa.uuid).art).toEqual(art('0635185029'));

            context.player1.clickPrompt('Take nothing');
        });

        it('with Random alt, picks each copy\'s art on its own, the promos and the standard art included', async function() {
            // each roll picks one of Battlefield Marine's 3 choices in turn: Hyperspace, Weekly Play, standard
            const rolls = [0, 0.5, 0.9];
            let roll = 0;
            await contextRef.setupTestAsync({
                phase: 'action',
                cardArtCatalogue: boardCardArtCatalogue,
                cardArtRandom: () => rolls[roll++ % rolls.length],
                player1: {
                    cardArt: 'random',
                    hand: ['battlefield-marine', 'battlefield-marine', 'battlefield-marine'],
                },
            });
            const { context } = contextRef;

            const arts = context.player1.findCardsByName('battlefield-marine').map((card) => card.art?.id ?? 'standard');
            expect(arts.sort()).toEqual(['5087702976', '8872086850', 'standard']);
        });

        it('with Standard, gives every card its standard art', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                cardArtCatalogue: boardCardArtCatalogue,
                player1: {
                    cardArt: 'standard',
                    groundArena: [{ card: 'wampa', upgrades: ['shield'] }],
                    leader: 'leia-organa#alliance-general',
                },
            });
            const { context } = contextRef;

            expect(context.wampa.art).toBeUndefined();
            expect(context.wampa.upgrades[0].art).toBeUndefined();
            expect(context.leiaOrgana.art).toBeUndefined();
        });

        it('gives every card its standard art on a server with no alternate arts', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    cardArt: 'best',
                    groundArena: ['wampa'],
                },
            });
            const { context } = contextRef;

            expect(context.wampa.art).toBeUndefined();
        });
    });
});
