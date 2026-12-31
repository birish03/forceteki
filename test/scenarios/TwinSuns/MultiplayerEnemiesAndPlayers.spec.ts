// Cards that asked the player to choose one opponent where their text reaches further, in three-player games: "each enemy
// unit" is every opponent's unit, "the defending player" is the attacked player, "a deck" offers every player's deck in one
// question, and "choose 2 players" can be any two players (card notes in long-term-project-docs/twin-suns/card-test-needs).
describe('Twin Suns enemies and players', function () {
    integration(function (contextRef) {
        it('Luke Skywalker, Answering the Call deals 3 damage to every opponent\'s units without asking for an opponent', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['luke-skywalker#answering-the-call'], groundArena: ['porg', 'wampa'], spaceArena: ['awing'], hasInitiative: true },
                player2: { groundArena: ['atst'], spaceArena: ['corellian-freighter'] },
                player3: { groundArena: ['consular-security-force'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.lukeSkywalker);

            expect(context.atst.damage).toBe(3);
            expect(context.corellianFreighter.damage).toBe(3);
            expect(context.consularSecurityForce.damage).toBe(3);
            expect(context.wampa.damage).toBe(0);
            expect(context.awing.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('Disruptive Burst gives every opponent\'s units -1/-1', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['disruptive-burst'], groundArena: ['fifth-brother#fear-hunter'], hasInitiative: true },
                player2: { groundArena: ['consular-security-force'] },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.disruptiveBurst);

            expect(context.consularSecurityForce.getPower()).toBe(2);
            expect(context.consularSecurityForce.getHp()).toBe(6);
            expect(context.wampa.getPower()).toBe(3);
            expect(context.wampa.getHp()).toBe(4);
            expect(context.fifthBrother.getPower()).toBe(2);
            expect(context.player2).toBeActivePlayer();
        });

        describe('Reanimated Night Trooper', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['reanimated-night-trooper'], deck: ['battlefield-marine'] },
                    player2: { hand: ['vanquish'], deck: ['daring-raid'], hasInitiative: true },
                    player3: { deck: ['open-fire', 'repair'] },
                });
            });

            it('offers every player\'s deck in one question', function () {
                const { context } = contextRef;

                context.player2.clickCard(context.vanquish);
                context.player2.clickCard(context.reanimatedNightTrooper);

                expect(context.player1).toHaveExactPromptButtons(['Your deck', 'player2\'s deck', 'player3\'s deck']);
                context.player1.clickPrompt('player3\'s deck');

                expect(context.player1).toHaveExactSelectableDisplayPromptCards([context.openFire]);
                context.player1.clickDisplayCardPromptButton(context.openFire.uuid, 'discard');

                expect(context.openFire).toBeInZone('discard', context.player3);
                expect(context.player3.deck).toEqual([context.repair]);
                expect(context.daringRaid).toBeInZone('deck', context.player2);
            });

            it('still offers the player\'s own deck', function () {
                const { context } = contextRef;

                context.player2.clickCard(context.vanquish);
                context.player2.clickCard(context.reanimatedNightTrooper);
                context.player1.clickPrompt('Your deck');

                expect(context.player1).toHaveExactSelectableDisplayPromptCards([context.battlefieldMarine]);
                context.player1.clickDisplayCardPromptButton(context.battlefieldMarine.uuid, 'leave');

                expect(context.battlefieldMarine).toBeInZone('deck', context.player1);
            });
        });

        it('Valiant Assault Ship compares resources with the defending player, without asking for an opponent', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { spaceArena: ['valiant-assault-ship'], resources: 5, hasInitiative: true },
                player2: { resources: 7 },
                player3: { resources: 6 },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.valiantAssaultShip);
            context.player1.clickCard(context.p3Base);

            // 3 power, +2 because the attacked player controls more resources
            expect(context.p3Base.damage).toBe(5);
            expect(context.p2Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        describe('Chio Fain', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['chio-fain#fourarmed-slicer'], deck: ['vanquish'], hasInitiative: true },
                    player2: { deck: ['repair'] },
                    player3: { deck: ['resupply'] },
                });
            });

            it('can make any 2 players draw, the player included or not', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);
                context.player1.clickCard(context.chioFain);
                context.player1.clickCard(context.p2Base);

                // every player is listed, the player first; Done waits for exactly 2 of them
                expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3', 'Done', 'Pass']);
                expect(context.player1).toHaveDisabledPromptButton('Done');
                context.player1.clickPrompt('player2');
                expect(context.player1).toHaveDisabledPromptButton('Done');
                context.player1.clickPrompt('player3');
                expect(context.player1).toHaveEnabledPromptButton('Done');
                context.player1.clickPrompt('Done');

                expect(context.allPlayers.map((player) => player.handSize)).toEqual([handSizes[0], handSizes[1] + 1, handSizes[2] + 1]);
                expect(context.repair).toBeInZone('hand', context.player2);
                expect(context.resupply).toBeInZone('hand', context.player3);
            });

            it('can still be passed', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);
                context.player1.clickCard(context.chioFain);
                context.player1.clickCard(context.p2Base);
                context.player1.clickPrompt('Pass');

                expect(context.allPlayers.map((player) => player.handSize)).toEqual(handSizes);
                expect(context.player2).toBeActivePlayer();
            });

            it('can be passed with players selected', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);
                context.player1.clickCard(context.chioFain);
                context.player1.clickCard(context.p2Base);
                context.player1.clickPrompt('You');
                context.player1.clickPrompt('player3');
                context.player1.clickPrompt('Pass');

                expect(context.allPlayers.map((player) => player.handSize)).toEqual(handSizes);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('Count Dooku, Offering Aid lets the player choose any 2 players to heal and create a Battle Droid', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', base: { card: 'echo-base', damage: 2 }, resources: 1, hasInitiative: true },
                player2: { base: { card: 'jabbas-palace', damage: 3 } },
                player3: { base: { card: 'tarkintown', damage: 4 } },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.countDooku);

            expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3', 'Done', 'Cancel']);
            context.player1.clickPrompt('You');
            context.player1.clickPrompt('player3');
            context.player1.clickPrompt('Done');

            expect(context.p1Base.damage).toBe(1);
            expect(context.p2Base.damage).toBe(3);
            expect(context.p3Base.damage).toBe(3);
            expect(context.player1.findCardsByName('battle-droid').length).toBe(1);
            expect(context.player2.findCardsByName('battle-droid').length).toBe(0);
            expect(context.player3.findCardsByName('battle-droid').length).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('Senatorial Corvette makes every opponent discard a card', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['vanquish'], hasInitiative: true },
                player2: { spaceArena: ['senatorial-corvette'] },
                player3: { hand: ['wampa', 'atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.vanquish);
            context.player1.clickCard(context.senatorialCorvette);

            // the Corvette's controller is player2: its opponents are player1 (whose hand is now empty) and player3
            expect(context.player3).toBeAbleToSelectExactly([context.wampa, context.atst]);
            context.player3.clickCard(context.atst);

            expect(context.atst).toBeInZone('discard', context.player3);
            expect(context.wampa).toBeInZone('hand', context.player3);
        });

        it('Reckless Gunslinger deals 1 damage to every player\'s base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['reckless-gunslinger'], hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.recklessGunslinger);

            expect([context.p1Base.damage, context.p2Base.damage, context.p3Base.damage]).toEqual([1, 1, 1]);
        });

        it('Hold for Questioning looks at the hand of the exhausted unit\'s controller', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['hold-for-questioning'], hasInitiative: true },
                player2: { hand: ['resupply'], groundArena: ['battlefield-marine'] },
                player3: { hand: ['superlaser-technician', 'wampa'], groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.holdForQuestioning);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.atst]);
            context.player1.clickCard(context.atst);

            // AT-ST is Villainy: Superlaser Technician is the only card in player3's hand that shares an aspect with it
            expect(context.player1).toHaveExactDisplayPromptCards({
                selectable: [context.superlaserTechnician],
                invalid: [context.wampa]
            });
            context.player1.clickCardInDisplayCardPrompt(context.superlaserTechnician);

            expect(context.superlaserTechnician).toBeInZone('discard', context.player3);
            expect(context.resupply).toBeInZone('hand', context.player2);
        });

        it('Anakin Skywalker, I\'m Taking Him Now deals 2 damage to every opponent\'s units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['anakin-skywalker#im-taking-him-now'], groundArena: ['wampa'], hasInitiative: true },
                player2: { groundArena: ['atst'] },
                player3: { groundArena: ['consular-security-force'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.anakinSkywalker);
            context.player1.clickPrompt('Deal 2 damage to each enemy unit');

            expect(context.atst.damage).toBe(2);
            expect(context.consularSecurityForce.damage).toBe(2);
            expect(context.wampa.damage).toBe(0);
        });

        it('General Hux, Malicious Compliance can\'t attack bases while any opponent controls a ground unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['general-hux#malicious-compliance', 'atst'], hasInitiative: true },
                player2: { spaceArena: ['cartel-spacer'] },
                player3: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.generalHux);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickPrompt('Cancel');

            // with no ground unit left on any opponent's side, he can
            context.player1.clickCard(context.atst);
            context.player1.clickCard(context.battlefieldMarine);
            context.player2.clickCard(context.cartelSpacer);
            context.player2.clickCard(context.player1.base);
            context.player3.claimInitiative();
            context.player1.clickCard(context.generalHux);
            expect(context.player1).toBeAbleToSelectExactly([context.player2.base, context.player3.base]);
            context.player1.clickCard(context.player2.base);
        });
    });
});
