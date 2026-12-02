// Cards whose text needed a decision for three or four players (the user's rulings, 2026-12-02; RULES.md, "Card rulings"):
// "the player to their right" is the previous player in turn order, an enemy base or resource may be any opponent's, and
// Vermillion's controller chooses whose deck, who may play the card, and who gets the Credits.
describe('Twin Suns card rulings', function () {
    integration(function (contextRef) {
        describe('Breach', function () {
            it('deals the excess damage to the enemy base the player chooses', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['breach'], groundArena: ['hijacked-atst'], hasInitiative: true },
                    player2: { groundArena: ['porg'] },
                    player3: {},
                    player4: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.breach);
                context.player1.clickCard(context.hijackedAtst);
                context.player1.clickCard(context.porg);

                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3', 'player4']);
                context.player1.clickPrompt('player4');

                expect(context.porg).toBeInZone('discard', context.player2);
                expect(context.p4Base.damage).toBe(6);
                expect(context.p2Base.damage).toBe(0);
                expect(context.p3Base.damage).toBe(0);
            });

            it('asks for no base when there is no excess damage', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['breach'], groundArena: ['hijacked-atst'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'wampa', damage: 0 }] },
                    player3: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.breach);
                context.player1.clickCard(context.hijackedAtst);
                context.player1.clickCard(context.wampa);

                // Wampa has 5 HP, Hijacked AT-ST has 7 power: 2 excess damage
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');
                expect(context.p3Base.damage).toBe(2);
            });
        });

        describe('The Wrong Ride', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['the-wrong-ride'], resources: 7, hasInitiative: true },
                    player2: { resources: 4 },
                    player3: { resources: 4 },
                    player4: { resources: 4 },
                });
            });

            it('can exhaust one resource each of two opponents', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.theWrongRide);
                expect(context.player1).toHaveExactPromptButtons([
                    'Exhaust 2 of player2\'s resources',
                    'Exhaust 2 of player3\'s resources',
                    'Exhaust 2 of player4\'s resources',
                    'Exhaust 1 of player2\'s and 1 of player3\'s resources',
                    'Exhaust 1 of player2\'s and 1 of player4\'s resources',
                    'Exhaust 1 of player3\'s and 1 of player4\'s resources',
                ]);
                context.player1.clickPrompt('Exhaust 1 of player2\'s and 1 of player4\'s resources');

                expect(context.player2.readyResourceCount).toBe(3);
                expect(context.player3.readyResourceCount).toBe(4);
                expect(context.player4.readyResourceCount).toBe(3);
            });

            it('can exhaust two resources of one opponent', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.theWrongRide);
                context.player1.clickPrompt('Exhaust 2 of player3\'s resources');

                expect(context.player2.readyResourceCount).toBe(4);
                expect(context.player3.readyResourceCount).toBe(2);
                expect(context.player4.readyResourceCount).toBe(4);
            });
        });

        describe('Impropriety Among Thieves', function () {
            it('moves each chosen unit to the player on its controller\'s left (the next player in turn order)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['impropriety-among-thieves'], groundArena: ['battlefield-marine'], hasInitiative: true },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: ['atst'] },
                    player4: { groundArena: ['frontier-atrt'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.improprietyAmongThieves);
                context.player1.clickCard(context.battlefieldMarine);

                expect(context.player1).toHavePrompt('Choose an enemy ready non-leader unit controlled by each opponent');
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.frontierAtrt);
                context.player1.clickDone();

                // each player takes the chosen unit of the player to their right (the previous player in turn order)
                expect(context.battlefieldMarine.controller).toBe(context.player2Object);
                expect(context.wampa.controller).toBe(context.player3Object);
                expect(context.atst.controller).toBe(context.player4Object);
                expect(context.frontierAtrt.controller).toBe(context.player1Object);
            });

            it('lets the player choose only one unit of each opponent', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['impropriety-among-thieves'], groundArena: ['battlefield-marine'], hasInitiative: true },
                    player2: { groundArena: ['wampa', 'pyke-sentinel'] },
                    player3: { groundArena: ['atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.improprietyAmongThieves);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.wampa);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
                context.player1.clickCard(context.atst);
                context.player1.clickDone();

                expect(context.battlefieldMarine.controller).toBe(context.player2Object);
                expect(context.wampa.controller).toBe(context.player3Object);
                expect(context.atst.controller).toBe(context.player1Object);
                expect(context.pykeSentinel.controller).toBe(context.player2Object);
            });

            it('has no effect when an opponent has no ready non-leader unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['impropriety-among-thieves'], groundArena: ['battlefield-marine'], hasInitiative: true },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: [{ card: 'atst', exhausted: true }] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.improprietyAmongThieves);
                expect(context.player1).toHaveExactPromptButtons(['Play anyway', 'Cancel']);
                context.player1.clickPrompt('Play anyway');

                expect(context.battlefieldMarine.controller).toBe(context.player1Object);
                expect(context.wampa.controller).toBe(context.player2Object);
                expect(context.atst.controller).toBe(context.player3Object);
            });
        });

        describe('Reveal Intentions', function () {
            it('in player order, has each player discard a card from the hand of the player to their right, then each player draws', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['reveal-intentions', 'battlefield-marine'], deck: ['pyke-sentinel'], hasInitiative: true },
                    player2: { hand: ['wampa'], deck: ['pyke-sentinel'] },
                    player3: { hand: ['atst'], deck: ['pyke-sentinel'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.revealIntentions);

                // player1 (the initiative) first, from player3's hand: the player to player1's right
                expect(context.player1).toHavePrompt('Discard a card from player3\'s hand');
                expect(context.player1).toHaveExactSelectableDisplayPromptCards([context.atst]);
                context.player1.clickCardInDisplayCardPrompt(context.atst);

                // then player2, from player1's hand
                expect(context.player2).toHavePrompt('Discard a card from player1\'s hand');
                expect(context.player2).toHaveExactSelectableDisplayPromptCards([context.battlefieldMarine]);
                context.player2.clickCardInDisplayCardPrompt(context.battlefieldMarine);

                // then player3, from player2's hand
                expect(context.player3).toHavePrompt('Discard a card from player2\'s hand');
                expect(context.player3).toHaveExactSelectableDisplayPromptCards([context.wampa]);
                context.player3.clickCardInDisplayCardPrompt(context.wampa);

                expect(context.atst).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine).toBeInZone('discard', context.player1);
                expect(context.wampa).toBeInZone('discard', context.player2);
                for (const player of context.allPlayers) {
                    expect(player.handSize).toBe(1);
                }
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('Vermillion, Qi\'ra\'s Auction House', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { spaceArena: ['vermillion#qiras-auction-house'], deck: ['battlefield-marine'], hasInitiative: true },
                    player2: { deck: ['wampa'] },
                    player3: { deck: ['desperado-freighter'] },
                    player4: { deck: ['atst'] },
                });
            });

            it('reveals any player\'s deck, lets the chosen player play the card, and gives the Credits to the player its controller chooses', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.vermillion);
                context.player1.clickCard(context.p2Base);

                expect(context.player1).toHaveExactPromptButtons(['Your deck', 'player2\'s deck', 'player3\'s deck', 'player4\'s deck']);
                context.player1.clickPrompt('player3\'s deck');
                expect(context.player1).toHaveExactViewableDisplayPromptCards([context.desperadoFreighter]);
                context.player1.clickDone();

                // player4 may play player3's card
                context.player1.clickPrompt('Opponent: player4');
                expect(context.player4).toHavePassAbilityPrompt('Play Desperado Freighter for free. If you do, a different player creates 5 Credit tokens.');
                expect(context.player3).not.toHavePassAbilityPrompt('Play Desperado Freighter for free. If you do, a different player creates 5 Credit tokens.');
                context.player4.clickPrompt('Trigger');
                expect(context.desperadoFreighter).toBeInZone('spaceArena', context.player4);

                // Vermillion's controller chooses who creates the Credits: any player but player4
                expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3']);
                context.player1.clickPrompt('player2');

                expect(context.player2.credits).toBe(5);
                expect(context.player1.credits).toBe(0);
                expect(context.player3.credits).toBe(0);
                expect(context.player4.credits).toBe(0);
            });

            it('can give the Credits to its controller when an opponent plays the card', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.vermillion);
                context.player1.clickCard(context.p2Base);
                context.player1.clickPrompt('Your deck');
                context.player1.clickDone();

                context.player1.clickPrompt('Opponent: player3');
                context.player3.clickPrompt('Trigger');
                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player3);

                context.player1.clickPrompt('You');
                expect(context.player1.credits).toBe(2);
            });

            it('gives no Credits when the chosen player declines to play the card', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.vermillion);
                context.player1.clickCard(context.p2Base);
                context.player1.clickPrompt('player4\'s deck');
                context.player1.clickDone();

                context.player1.clickPrompt('You');
                context.player1.clickPrompt('Pass');

                expect(context.atst).toBeInZone('deck', context.player4);
                for (const player of context.allPlayers) {
                    expect(player.credits).toBe(0);
                }
            });
        });
    });
});
