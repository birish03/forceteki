describe('Quinlan Vos, Sticking the Landing', function () {
    integration(function (contextRef) {
        it('Quinlan Vos\'s leader undeployed ability should deal 1 damage to an enemy unit that costs the same as the played unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['battlefield-marine', 'the-emperors-legion'],
                    groundArena: ['lothal-insurgent'],
                    leader: 'quinlan-vos#sticking-the-landing',
                },
                player2: {
                    hand: ['crafty-smuggler'],
                    groundArena: ['wampa', 'specforce-soldier'],
                    spaceArena: ['green-squadron-awing']
                },
            });

            const { context } = contextRef;

            // we play an event, nothing happen
            context.player1.clickCard(context.theEmperorsLegion);
            context.player1.clickPrompt('Play anyway');

            // opponent play a unit, nothing happen
            context.player2.clickCard(context.craftySmuggler);

            // play a 2-cost unit
            context.player1.clickCard(context.battlefieldMarine);

            // can pass this trigger
            expect(context.player1).toHavePassAbilityPrompt('Exhaust this leader to deal 1 damage to an enemy unit that costs the same as the played unit');
            context.player1.clickPrompt('Trigger');

            expect(context.player1).toBeAbleToSelectExactly([context.craftySmuggler, context.greenSquadronAwing]);
            context.player1.clickCard(context.greenSquadronAwing);

            // should deal 1 damage to a 2-cost enemy unit
            expect(context.player2).toBeActivePlayer();
            expect(context.greenSquadronAwing.damage).toBe(1);
            expect(context.quinlanVos.exhausted).toBeTrue();
        });

        it('Quinlan Vos\'s leader undeployed ability should not be triggered by playing a Pilot as an upgrade', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['dagger-squadron-pilot'],
                    spaceArena: ['cartel-turncoat'],
                    leader: 'quinlan-vos#sticking-the-landing',
                },
                player2: {
                    hand: ['crafty-smuggler'],
                    groundArena: ['wampa', 'specforce-soldier'],
                    spaceArena: ['green-squadron-awing']
                },
            });

            const { context } = contextRef;

            context.player1.clickCard(context.daggerSquadronPilot);
            context.player1.clickPrompt('Play Dagger Squadron Pilot with Piloting');
            context.player1.clickCard(context.cartelTurncoat);

            expect(context.player2).toBeActivePlayer();
        });

        it('Quinlan Vos\'s leader deployed ability should deal 1 damage to an enemy unit that costs the same as the played unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['battlefield-marine', 'desperado-freighter', 'resupply'],
                    groundArena: ['lothal-insurgent'],
                    leader: { card: 'quinlan-vos#sticking-the-landing', deployed: true },
                },
                player2: {
                    hand: ['crafty-smuggler'],
                    groundArena: ['wampa', 'specforce-soldier'],
                    spaceArena: ['green-squadron-awing']
                },
            });

            const { context } = contextRef;

            // we play an event, nothing happen
            context.player1.clickCard(context.resupply);

            // opponent play a unit, nothing happen
            context.player2.clickCard(context.craftySmuggler);

            // play a 2-cost unit
            context.player1.clickCard(context.battlefieldMarine);

            // should deal damage to an enemy unit with a cost equal or less than 2
            expect(context.player1).toBeAbleToSelectExactly([context.specforceSoldier, context.craftySmuggler, context.greenSquadronAwing]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickCard(context.greenSquadronAwing);

            expect(context.player2).toBeActivePlayer();
            expect(context.greenSquadronAwing.damage).toBe(1);

            context.player2.passAction();

            // exhaust quinlan
            context.player1.clickCard(context.quinlanVos);
            context.player1.clickCard(context.p2Base);

            context.player2.passAction();

            // play a 5-cost unit
            context.player1.clickCard(context.desperadoFreighter);

            // should deal damage to an enemy unit with a cost equal or less than 5
            expect(context.player1).toBeAbleToSelectExactly([context.specforceSoldier, context.craftySmuggler, context.greenSquadronAwing, context.wampa]);
            context.player1.clickCard(context.wampa);

            expect(context.player2).toBeActivePlayer();
            expect(context.wampa.damage).toBe(1);
        });

        it('Quinlan Vos\'s leader deployed ability should not be triggered by playing a Pilot as an upgrade', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['dagger-squadron-pilot'],
                    spaceArena: ['cartel-turncoat'],
                    leader: { card: 'quinlan-vos#sticking-the-landing', deployed: true },
                },
                player2: {
                    hand: ['crafty-smuggler'],
                    groundArena: ['wampa', 'specforce-soldier'],
                    spaceArena: ['green-squadron-awing']
                },
            });

            const { context } = contextRef;

            context.player1.clickCard(context.daggerSquadronPilot);
            context.player1.clickPrompt('Play Dagger Squadron Pilot with Piloting');
            context.player1.clickCard(context.cartelTurncoat);

            expect(context.player2).toBeActivePlayer();
        });

        it('Quinlan Vos\'s leader undeployed ability should trigger when its controller plays a unit owned by the opponent from the opponent\'s discard pile', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['takedown'],
                    leader: 'quinlan-vos#sticking-the-landing',
                },
                player2: {
                    groundArena: ['echo-base-defender', 'wampa', 'battlefield-marine'],
                    spaceArena: ['stolen-athauler']
                },
            });

            const { context } = contextRef;

            // defeat the opponent's Stolen AT-Hauler, its When Defeated lets player1 play it from player2's discard pile
            context.player1.clickCard(context.takedown);
            context.player1.clickCard(context.stolenAthauler);
            expect(context.stolenAthauler).toBeInZone('discard', context.player2);

            context.player2.passAction();

            // play the 3-cost Stolen AT-Hauler owned by player2
            context.player1.clickCard(context.stolenAthauler);
            expect(context.stolenAthauler).toBeInZone('spaceArena', context.player1);

            expect(context.player1).toHavePassAbilityPrompt('Exhaust this leader to deal 1 damage to an enemy unit that costs the same as the played unit');
            context.player1.clickPrompt('Trigger');

            expect(context.player1).toBeAbleToSelectExactly([context.echoBaseDefender]);
            context.player1.clickCard(context.echoBaseDefender);

            expect(context.player2).toBeActivePlayer();
            expect(context.echoBaseDefender.damage).toBe(1);
            expect(context.quinlanVos.exhausted).toBeTrue();
        });

        it('Quinlan Vos\'s leader undeployed ability should use the cost of the unit that a Clone copied, also when the Clone has been defeated since', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['clone'],
                    leader: 'quinlan-vos#sticking-the-landing',
                    base: { card: 'kestro-city', upgrades: ['trap-field'] }
                },
                player2: {
                    groundArena: ['battlefield-marine', 'wampa', 'consular-security-force']
                },
            });

            const { context } = contextRef;

            context.player1.clickCard(context.clone);
            context.player1.clickCard(context.battlefieldMarine);

            // Trap Field defeats the Clone first
            context.player1.clickPrompt('Defeat this upgrade to deal 3 damage to Battlefield Marine');
            expect(context.clone).toBeInZone('discard');

            context.player1.clickPrompt('Trigger');
            // the same cost as the Battlefield Marine that the Clone was
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('Quinlan Vos\'s leader deployed ability should use the cost of the unit that a Clone copied, also when the Clone has been defeated since', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['clone'],
                    leader: { card: 'quinlan-vos#sticking-the-landing', deployed: true },
                    base: { card: 'kestro-city', upgrades: ['trap-field'] }
                },
                player2: {
                    groundArena: ['battlefield-marine', 'wampa', 'consular-security-force']
                },
            });

            const { context } = contextRef;

            context.player1.clickCard(context.clone);
            context.player1.clickCard(context.battlefieldMarine);

            // Trap Field defeats the Clone first
            context.player1.clickPrompt('Defeat this upgrade to deal 3 damage to Battlefield Marine');
            expect(context.clone).toBeInZone('discard');

            // the Battlefield Marine that the Clone was costs 2, Clone 7
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
