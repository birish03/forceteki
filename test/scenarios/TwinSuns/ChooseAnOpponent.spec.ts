// "An opponent" with several opponents: the ability's player chooses which opponent it affects (CR 11.4.2).
describe('Twin Suns choosing an opponent', function () {
    integration(function (contextRef) {
        describe('Viper Probe Droid ("look at an opponent\'s hand") in a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['viper-probe-droid'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa'],
                    },
                    player3: {
                        hand: ['pyke-sentinel', 'cartel-spacer'],
                    },
                    player4: {
                        hand: ['alliance-xwing'],
                    },
                });
            });

            it('asks which opponent, then shows only that opponent\'s hand', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.viperProbeDroid);

                expect(context.player1).toHavePrompt('Choose an opponent for \'Look at an opponent\'s hand.\'');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3', 'player4']);
                context.player1.clickPrompt('player3');

                expect(context.player1).toHaveExactViewableDisplayPromptCards([context.pykeSentinel, context.cartelSpacer]);
                context.player1.clickDone();

                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('in a three-player game', function () {
            const player2 = { groundArena: ['pyke-sentinel'], spaceArena: ['cartel-spacer'], hand: ['vanquish', 'repair'], resources: 4 };
            const player3 = { groundArena: ['wampa'], spaceArena: ['tieln-fighter'], hand: ['confiscate', 'waylay'], resources: 4 };

            const setupAsync = (player1: object, others: { player2?: object; player3?: object } = {}) => contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true, ...player1 },
                player2: { ...player2, ...others.player2 },
                player3: { ...player3, ...others.player3 },
            });

            it('Mid Rim Sharpshooter makes only the chosen opponent discard, chosen once the resource is paid', async function () {
                await setupAsync({ hand: ['mid-rim-sharpshooter'] });
                const { context } = contextRef;

                context.player1.clickCard(context.midRimSharpshooter);
                context.player1.clickPrompt('Trigger');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');
                context.player3.clickCard(context.waylay);

                expect(context.waylay).toBeInZone('discard', context.player3);
                expect(context.player2.handSize).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });

            it('Ninth Sister deals damage for the one card the chosen opponent discards', async function () {
                await setupAsync({ hand: ['ninth-sister#hulking-inquisitor'] });
                const { context } = contextRef;

                context.player1.clickCard(context.ninthSister);
                context.player1.clickPrompt('player3');
                context.player3.clickCard(context.waylay);
                expect(context.player2.handSize).toBe(2);

                context.player1.clickPrompt('Trigger');
                context.player1.setDistributeDamagePromptState(new Map([[context.pykeSentinel, 3]]));
                expect(context.pykeSentinel).toBeInZone('discard', context.player2);
            });

            it('Cunning asks for an opponent when that option is chosen', async function () {
                await setupAsync({ hand: ['cunning'] });
                const { context } = contextRef;

                context.player1.clickCard(context.cunning);
                context.player1.clickPrompt('An opponent discards a random card from their hand');
                expect(context.player1).toHavePrompt('Choose an opponent for \'Cunning\'');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');

                expect(context.player3.handSize).toBe(1);
                expect(context.player2.handSize).toBe(2);
                context.player1.clickPrompt('Give a unit +4/+0 for this phase');
                context.player1.clickCard(context.wampa);
                expect(context.player2).toBeActivePlayer();
            });

            it('Vigilance asks for an opponent only if their deck is discarded from', async function () {
                await setupAsync({ hand: ['vigilance'], base: { card: 'echo-base', damage: 5 } });
                const { context } = contextRef;
                const deckSizes = [context.player2.deck.length, context.player3.deck.length];

                context.player1.clickCard(context.vigilance);
                context.player1.clickPrompt('Give a Shield token to a unit.');
                context.player1.clickCard(context.wampa);
                context.player1.clickPrompt('Discard 6 cards from an opponent\'s deck.');
                context.player1.clickPrompt('player3');

                expect(context.player2.deck.length).toBe(deckSizes[0]);
                expect(context.player3.deck.length).toBe(deckSizes[1] - 6);
                expect(context.player2).toBeActivePlayer();
            });

            it('Satine Kryze gives each unit an action that discards from one opponent\'s deck', async function () {
                await setupAsync({ groundArena: ['satine-kryze#committed-to-peace', 'atst'] });
                const { context } = contextRef;
                const deckSizes = [context.player2.deck.length, context.player3.deck.length];

                context.player1.clickCard(context.atst);
                context.player1.clickPrompt('Discard cards from an opponent\'s deck equal to half this unit\'s remaining HP, rounded up');
                context.player1.clickPrompt('player3');

                // AT-ST has 7 HP
                expect(context.player2.deck.length).toBe(deckSizes[0]);
                expect(context.player3.deck.length).toBe(deckSizes[1] - 4);

                // an enemy's unit has the action too, and its controller's opponents are the others
                context.player2.clickCard(context.pykeSentinel);
                context.player2.clickPrompt('Discard cards from an opponent\'s deck equal to half this unit\'s remaining HP, rounded up');
                expect(context.player2).toHaveExactPromptButtons(['player3', 'player1']);
                context.player2.clickPrompt('player1');
            });

            it('Xanadu Blood exhausts a resource of one opponent', async function () {
                await setupAsync({ hand: ['xanadu-blood#cad-banes-reward'], groundArena: ['greedo#slow-on-the-draw'] });
                const { context } = contextRef;

                context.player1.clickCard(context.xanaduBlood);
                context.player1.clickCard(context.greedo);
                context.player1.clickPrompt('Exhaust an enemy resource');
                context.player1.clickPrompt('player3');

                expect(context.player2.readyResourceCount).toBe(4);
                expect(context.player3.readyResourceCount).toBe(3);
            });

            it('Lieutenant Gorn takes one Credit token, from an opponent who has one', async function () {
                await setupAsync({ groundArena: ['lieutenant-gorn#i-deserve-worse'] }, { player2: { credits: 1 }, player3: { credits: 2 } });
                const { context } = contextRef;

                context.player1.clickCard(context.lieutenantGorn);
                context.player1.clickCard(context.player3.base);
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');

                expect(context.player1.credits).toBe(1);
                expect(context.player2.credits).toBe(1);
                expect(context.player3.credits).toBe(1);
            });

            it('Lieutenant Gorn takes it without asking from the only opponent who has one', async function () {
                await setupAsync({ groundArena: ['lieutenant-gorn#i-deserve-worse'] }, { player3: { credits: 1 } });
                const { context } = contextRef;

                context.player1.clickCard(context.lieutenantGorn);
                context.player1.clickCard(context.player3.base);
                expect(context.player1.credits).toBe(1);
                expect(context.player3.credits).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('Profundity\'s second discard is by the same player as the first', async function () {
                await setupAsync({ hand: ['profundity#we-fight'] });
                const { context } = contextRef;

                context.player1.clickCard(context.profundity);
                context.player1.clickPrompt('Opponent discards: player3');
                context.player3.clickCard(context.waylay);
                // their last card goes too, since player1 has none
                context.player3.clickCard(context.confiscate);

                expect(context.player3.handSize).toBe(0);
                expect(context.player2.handSize).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });

            it('Broken Horn chooses an opponent for each of its two sentences', async function () {
                await setupAsync({ hand: ['broken-horn#vizagos-pride'], resources: 10 }, { player2: { resources: 2 }, player3: { hand: [], resources: 12 } });
                const { context } = contextRef;

                context.player1.clickCard(context.brokenHorn);
                expect(context.player1).toHavePrompt('Choose an opponent for \'If you have fewer cards in hand than them, draw a card\'');
                context.player1.clickPrompt('player2');
                expect(context.player1).toHavePrompt('Choose an opponent for \'If you control fewer resources than them, resource the top card of your deck\'');
                context.player1.clickPrompt('player3');

                expect(context.player1.handSize).toBe(1);
                expect(context.player1.resources.length).toBe(11);
            });

            it('Broken Horn may choose an opponent for whom it does nothing', async function () {
                await setupAsync({ hand: ['broken-horn#vizagos-pride'], resources: 10 }, { player2: { resources: 2 }, player3: { hand: [], resources: 12 } });
                const { context } = contextRef;

                context.player1.clickCard(context.brokenHorn);
                context.player1.clickPrompt('player3');
                context.player1.clickPrompt('player2');

                expect(context.player1.handSize).toBe(0);
                expect(context.player1.resources.length).toBe(10);
            });
        });

        describe('Stolen Landspeeder in a three-player game', function () {
            it('asks which opponent takes control of it when it is played from hand', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['stolen-landspeeder'], hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.stolenLandspeeder);
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');
                expect(context.stolenLandspeeder).toBeInZone('groundArena', context.player3);
            });

            it('asks nothing when its Bounty plays it from the discard pile, since nobody takes control of it', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['wampa'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'stolen-landspeeder', owner: 'player1' }] },
                    player3: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.stolenLandspeeder);
                context.player1.clickPrompt('Trigger');

                expect(context.stolenLandspeeder).toBeInZone('groundArena', context.player1);
                expect(context.stolenLandspeeder).toHaveExactUpgradeNames(['experience']);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('C-3PO (Die Jedi Dogs) goes to the chosen opponent, and then every opponent of that player may use it, but not that player', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['c3po#die-jedi-dogs'], groundArena: ['wampa'], hasInitiative: true },
                player2: { groundArena: ['atst'] },
                player3: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.c3po);
            context.player1.clickPrompt('player3');
            expect(context.c3po).toBeInZone('groundArena', context.player3);
            context.readyCard(context.c3po);

            // player2, a third player to both its owner and its controller
            expect(context.player2).toBeAbleToSelect(context.c3po);
            context.player2.clickCard(context.c3po);
            expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.atst, context.battlefieldMarine]);
            context.player2.clickCard(context.wampa);
            expect(context.wampa.damage).toBe(context.c3po.getPower());
            expect(context.c3po.exhausted).toBeTrue();
            context.readyCard(context.c3po);

            // its controller can only attack with it
            context.player3.clickCard(context.c3po);
            expect(context.player3).toBeAbleToSelectExactly([context.wampa, context.atst, context.p1Base, context.p2Base]);
            context.player3.clickCard(context.p2Base);
            context.readyCard(context.c3po);

            context.player1.clickCard(context.c3po);
            context.player1.clickCard(context.atst);
            expect(context.atst.damage).toBe(context.c3po.getPower());
            expect(context.player2).toBeActivePlayer();
        });
    });
});
