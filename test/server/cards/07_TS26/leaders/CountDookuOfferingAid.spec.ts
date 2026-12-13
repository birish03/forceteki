describe('Count Dooku, Offering Aid', function() {
    integration(function(contextRef) {
        it('Count Dooku\'s undeployed ability should heal 1 damage from base and create a Battle Droid token for both players', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'count-dooku#offering-aid',
                    groundArena: [{ card: 'wampa', damage: 2 }],
                    base: { card: 'echo-base', damage: 2 },
                    resources: 1
                },
                player2: {
                    base: { card: 'jabbas-palace', damage: 3 }
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.countDooku);

            expect(context.player2).toBeActivePlayer();
            expect(context.p1Base.damage).toBe(1);
            expect(context.p2Base.damage).toBe(2);
            const p1Droid = context.player1.findCardsByName('battle-droid');
            const p2Droid = context.player2.findCardsByName('battle-droid');

            expect(p1Droid.length).toBe(1);
            expect(p2Droid.length).toBe(1);
        });

        describe('Count Dooku\'s undeployed ability in a four-player game', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'count-dooku#offering-aid',
                        base: { card: 'echo-base', damage: 2 },
                        resources: 1,
                        hasInitiative: true
                    },
                    player2: { base: { card: 'jabbas-palace', damage: 3 } },
                    player3: { base: { card: 'tarkintown', damage: 4 } },
                    player4: { base: { card: 'chopper-base', damage: 5 } },
                });
            });

            it('lists every player by name and waits for exactly 2 of them', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.countDooku);
                expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3', 'player4', 'Done', 'Cancel']);
                expect(context.player1).toHaveDisabledPromptButton('Done');

                // a third choice is too many, and deselecting one makes the choice valid again
                context.player1.clickPrompt('player2');
                context.player1.clickPrompt('player3');
                context.player1.clickPrompt('player4');
                expect(context.player1).toHaveDisabledPromptButton('Done');
                context.player1.clickPrompt('player3');
                expect(context.player1).toHaveEnabledPromptButton('Done');
                expect(context.player1.currentPrompt().buttons.filter((button) => button.selected).map((button) => button.text))
                    .toEqual(['player2', 'player4']);
                context.player1.clickPrompt('Done');

                expect(context.countDooku.exhausted).toBeTrue();
                expect([context.p1Base, context.p2Base, context.p3Base, context.p4Base].map((base) => base.damage)).toEqual([2, 2, 4, 4]);
                expect(context.allPlayers.map((player) => player.findCardsByName('battle-droid').length)).toEqual([0, 1, 0, 1]);
                expect(context.player2).toBeActivePlayer();
            });

            it('can be cancelled before any player is chosen', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.countDooku);
                context.player1.clickPrompt('You');
                context.player1.clickPrompt('Cancel');

                expect(context.countDooku.exhausted).toBeFalse();
                expect(context.p1Base.damage).toBe(2);
                expect(context.player1).toBeActivePlayer();
            });
        });

        it('Count Dooku\'s undeployed ability can choose the player\'s teammate in 2v2', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: 'count-dooku#offering-aid',
                    resources: 1,
                    hasInitiative: true
                },
                player2: {},
                player3: { base: { card: 'tarkintown', damage: 4 } },
                player4: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.countDooku);
            expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3', 'player4', 'Done', 'Cancel']);
            context.player1.clickPrompt('You');
            context.player1.clickPrompt('player3');
            context.player1.clickPrompt('Done');

            expect(context.p3Base.damage).toBe(3);
            expect(context.allPlayers.map((player) => player.findCardsByName('battle-droid').length)).toEqual([1, 0, 1, 0]);
        });

        it('Count Dooku\'s deployed ability should create 2 Battle Droid tokens', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: { card: 'count-dooku#offering-aid', deployed: true },
                    groundArena: [{ card: 'wampa', damage: 2 }],
                    base: { card: 'echo-base', damage: 2 },
                },
                player2: {
                    base: { card: 'jabbas-palace', damage: 3 }
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.countDooku);
            context.player1.clickCard(context.p2Base);
            expect(context.player1).toHaveExactPromptButtons(['Restore 2', 'Create 2 Battle Droid tokens']);
            context.player1.clickPrompt('Restore 2');

            expect(context.player2).toBeActivePlayer();
            const p1Droid = context.player1.findCardsByName('battle-droid');
            const p2Droid = context.player2.findCardsByName('battle-droid');

            expect(p1Droid.length).toBe(2);
            expect(p2Droid.length).toBe(0);
        });
    });
});
