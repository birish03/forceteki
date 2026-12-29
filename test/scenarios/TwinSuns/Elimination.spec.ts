// Twin Suns elimination and the end of the game (CR 11.3, 12.6.2, 12.7).
describe('Twin Suns elimination', function () {
    integration(function (contextRef) {
        describe('when a player\'s base reaches 0 HP in a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: [{ card: 'battlefield-marine', upgrades: [{ card: 'academy-training', ownerAndController: 'player2' }] }],
                        base: { card: 'kestro-city', damage: 8 },
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa', { card: 'death-star-stormtrooper', owner: 'player3' }],
                        spaceArena: ['alliance-xwing'],
                        // 5 damage from defeat; player1's marine attacks for 3 + 2 (academy training)
                        base: { card: 'administrators-tower', damage: 25 },
                    },
                    player3: {
                        groundArena: ['consular-security-force'],
                        base: { card: 'kestro-city', damage: 10 },
                    },
                    player4: {
                        groundArena: ['frontier-atrt'],
                        base: { card: 'kestro-city', damage: 10 },
                    },
                });
            });

            it('eliminates that player, removes their cards and returns other players\' cards (CR 11.3.1)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.player2Object.isEliminated).toBeTrue();
                expect(context.getChatLogs(5).join('\n')).toContain('player2 has been eliminated');

                // player2's own cards leave play without being defeated
                expect(context.wampa).toBeInZone('outsideTheGame', context.player2);
                expect(context.allianceXwing).toBeInZone('outsideTheGame', context.player2);
                expect(context.p2Leader).toBeInZone('outsideTheGame', context.player2);

                // player2's upgrade on player1's unit leaves play too, so the marine is back to its printed stats
                expect(context.academyTraining).toBeInZone('outsideTheGame', context.player2);
                expect(context.battlefieldMarine.getPower()).toBe(3);

                // a card player3 owns that player2 controlled goes to player3's discard pile
                expect(context.deathStarStormtrooper).toBeInZone('discard', context.player3);

                // other players' cards are untouched
                expect(context.consularSecurityForce).toBeInZone('groundArena', context.player3);
            });

            it('heals the eliminating player\'s base by 5 (CR 12.6.2)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.p1Base.damage).toBe(3);
                expect(context.getChatLogs(5).join('\n')).toContain('player1 heals 5 damage from their base for eliminating player2');
            });

            it('skips the eliminated player, who is no longer anyone\'s opponent (CR 11.3.2)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.player1Object.opponents).toEqual([context.player3Object, context.player4Object]);

                // player2 is skipped: player3 acts next
                expect(context.player3).toBeActivePlayer();

                // player2's base can no longer be attacked
                context.player3.clickCard(context.consularSecurityForce);
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.frontierAtrt, context.p1Base, context.p4Base]);
                context.player3.clickCard(context.p4Base);

                expect(context.player4).toBeActivePlayer();
            });

            it('ends the game at the end of the phase; the most base HP left wins (CR 12.7.1)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);
                expect(context.getChatLogs(5).join('\n')).toContain('The game will end at the end of this phase');

                // the rest of the action phase still plays out
                expect(context.game.isEnded).toBeFalse();
                context.player3.clickPrompt('Claim Blast');
                context.player4.clickPrompt('Claim Initiative');
                context.player1.clickPrompt('Claim Plan');
                context.player1.clickCard(context.player1.player.hand[0]);

                // all three remaining bases are Kestro City: player1 has 4 damage (8 - 5 healed + 1 Blast), player3 10, player4 11
                expect(context.game.isEnded).toBeTrue();
                expect(context.game.winnerNames).toEqual(['player1']);
                expect(context.player1).toHavePrompt('player1 has won the game!');

                context.ignoreUnresolvedActionPhasePrompts = true;
            });
        });

        describe('when the eliminated player held the initiative', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['battlefield-marine'],
                        // 4 damage from defeat: player2's Wampa attacks for 4
                        base: { card: 'kestro-city', damage: 26 },
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                    },
                    player3: {
                        groundArena: ['frontier-atrt'],
                    },
                    player4: {},
                });
            });

            it('returns the initiative counter to the center, where another player can take it (CR 11.3.4)', function () {
                const { context } = contextRef;

                // player1 has the initiative and acts first; then player2 eliminates player1
                context.player1.clickCard(context.battlefieldMarine);
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                expect(context.player1Object.isEliminated).toBeTrue();
                expect(context.game.initiativePlayer).toBeNull();

                // player3 can now claim the initiative
                expect(context.player3).toBeActivePlayer();
                expect(context.player3).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast']);
            });
        });

        // they can't be affected any more (CR 11.3.2), but that changes nothing about what happened earlier in the phase
        describe('what happened to an eliminated player\'s units, or what they did, still counts for the rest of the phase:', function () {
            it('"if an enemy unit was defeated this phase" (Iden Versio, Inferno Squad Commander)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'iden-versio#inferno-squad-commander',
                        groundArena: ['consular-security-force', 'atst'],
                        base: { card: 'kestro-city', damage: 20 },
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['death-star-stormtrooper'], base: { card: 'kestro-city', damage: 27 } },
                    player3: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.consularSecurityForce);
                context.player1.clickCard(context.deathStarStormtrooper);
                context.player2.claimInitiative();
                context.player3.clickPrompt('Claim Blast');
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.p2Base);
                expect(context.player2.player.isEliminated).toBeTrue();

                const damageBefore = context.p1Base.damage;
                context.player1.clickCard(context.idenVersio);
                context.player1.clickPrompt('Heal 1 from base if an opponent\'s unit was defeated this phase');
                expect(context.p1Base.damage).toBe(damageBefore - 1);
            });

            it('"if an enemy unit left play this phase" (Boba Fett, Collecting the Bounty)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: { card: 'boba-fett#collecting-the-bounty', deployed: true },
                        groundArena: ['consular-security-force'],
                        resources: { readyCount: 0, exhaustedCount: 3 },
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['death-star-stormtrooper'], base: { card: 'kestro-city', damage: 27 } },
                    player3: {},
                });
                const { context } = contextRef;

                context.player1.clickCard(context.consularSecurityForce);
                context.player1.clickCard(context.deathStarStormtrooper);
                context.player2.claimInitiative();
                context.player3.clickPrompt('Claim Blast');

                // the attack that eliminates player2 is the one that ends here
                context.player1.clickCard(context.bobaFett);
                context.player1.clickCard(context.p2Base);
                expect(context.player2.player.isEliminated).toBeTrue();
                context.player1.clickPrompt('You');
                context.player1.chooseListOption('2');
                expect(context.player1.readyResourceCount).toBe(2);
            });

            it('"if your base was attacked this phase" (Greef Karga, Introductions Are in Order)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['greef-karga#introductions-are-in-order', 'wampa'] },
                    player2: { groundArena: ['battlefield-marine'], base: { card: 'kestro-city', damage: 27 }, hasInitiative: true },
                    player3: {},
                });
                const { context } = contextRef;

                context.player2.clickCard(context.battlefieldMarine);
                context.player2.clickCard(context.p1Base);
                context.player3.claimInitiative();
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.p2Base);
                expect(context.player2.player.isEliminated).toBeTrue();

                context.player1.clickCard(context.greefKarga);
                context.player1.clickPrompt('Create a Mandalorian token');
                expect(context.player1.findCardsByName('mandalorian').length).toBe(1);
            });

            it('"if an opponent attacked your base during their previous action this phase" (Fully Armed and Operational)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['fully-armed-and-operational', 'swoop-racer'], groundArena: ['wampa'] },
                    player2: { groundArena: ['battlefield-marine'], base: { card: 'kestro-city', damage: 27 }, hasInitiative: true },
                    player3: { groundArena: ['pyke-sentinel'] },
                });
                const { context } = contextRef;

                context.player2.clickCard(context.battlefieldMarine);
                context.player2.clickCard(context.p1Base);
                context.player3.claimInitiative();
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.p2Base);
                expect(context.player2.player.isEliminated).toBeTrue();

                context.player1.clickCard(context.fullyArmedAndOperational);
                expect(context.player1).toBeAbleToSelectExactly([context.swoopRacer]);
                context.player1.clickCard(context.swoopRacer);
                expect(context.player1).toHavePassAbilityPrompt('Ambush');
                context.player1.clickPrompt('Pass');
                expect(context.swoopRacer).toBeInZone('groundArena', context.player1);
            });
        });

        describe('when players are tied for the most base HP at the end of the game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['battlefield-marine'],
                        base: { card: 'kestro-city', damage: 5 },
                        hasInitiative: true,
                    },
                    player2: {
                        // 3 damage from defeat: player1's marine attacks for 3
                        base: { card: 'kestro-city', damage: 27 },
                    },
                    player3: {
                        base: { card: 'kestro-city', damage: 1 },
                    },
                });
            });

            it('shares the victory between them (CR 12.7.3)', function () {
                const { context } = contextRef;

                // player1 eliminates player2 and heals 5 (back to 0 damage); player3 has 1 damage
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);
                expect(context.p1Base.damage).toBe(0);

                // player3 takes Blast: player1 is now at 1 damage, the same as player3
                context.player3.clickPrompt('Claim Blast');
                expect(context.p1Base.damage).toBe(1);

                // player1 takes the initiative: everyone still in the game has now passed, so the phase and the game end
                context.player1.clickPrompt('Claim Initiative');

                expect(context.game.isEnded).toBeTrue();
                expect(context.game.winnerNames).toEqual(['player1', 'player3']);
                expect(context.getChatLogs(3).join('\n')).toContain('share the victory');

                context.ignoreUnresolvedActionPhasePrompts = true;
            });
        });
    });
});
