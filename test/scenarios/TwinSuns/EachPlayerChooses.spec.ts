// "Each player chooses a unit": every player still in the game chooses, one after another round the table, and no
// opponent is singled out. Merciless Contest's own spec covers the same for "non-leader unit".
describe('Twin Suns "each player chooses a unit"', function () {
    integration(function (contextRef) {
        const setup = (hand: string) => contextRef.setupTestAsync({
            phase: 'action',
            player1: { hand: [hand], groundArena: ['atst', 'pyke-sentinel'], hasInitiative: true },
            player2: { groundArena: ['wampa'], spaceArena: ['avenger#hunting-star-destroyer'] },
            player3: { groundArena: ['battlefield-marine', 'consular-security-force'] },
        });

        it('Time of Crisis: only the units nobody chose are dealt damage', async function () {
            await setup('time-of-crisis');
            const { context } = contextRef;

            context.player1.clickCard(context.timeOfCrisis);
            expect(context.player1).toBeAbleToSelectExactly([context.atst, context.pykeSentinel]);
            context.player1.clickCard(context.pykeSentinel);
            expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.avenger]);
            context.player2.clickCard(context.wampa);
            expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.consularSecurityForce]);
            expect(context.atst.damage).toBe(0);
            context.player3.clickCard(context.battlefieldMarine);

            expect(context.pykeSentinel.damage).toBe(0);
            expect(context.wampa.damage).toBe(0);
            expect(context.battlefieldMarine.damage).toBe(0);
            expect(context.atst.damage).toBe(3);
            expect(context.avenger.damage).toBe(3);
            expect(context.consularSecurityForce.damage).toBe(3);
            expect(context.player2).toBeActivePlayer();
        });

        it('Rhydonium Detonation: every player may return any non-leader unit, then the rest are defeated', async function () {
            await setup('rhydonium-detonation');
            const { context } = contextRef;
            const everyUnit = [context.atst, context.pykeSentinel, context.wampa, context.avenger, context.battlefieldMarine, context.consularSecurityForce];

            context.player1.clickCard(context.rhydoniumDetonation);
            expect(context.player1).toBeAbleToSelectExactly(everyUnit);
            context.player1.clickCard(context.atst);
            expect(context.player2).toBeAbleToSelectExactly(everyUnit);
            context.player2.clickPrompt('Choose nothing');
            expect(context.player3).toBeAbleToSelectExactly(everyUnit);
            context.player3.clickCard(context.battlefieldMarine);

            expect(context.atst).toBeInZone('hand', context.player1);
            expect(context.battlefieldMarine).toBeInZone('hand', context.player3);
            expect(context.pykeSentinel).toBeInZone('discard', context.player1);
            expect(context.wampa).toBeInZone('discard', context.player2);
            expect(context.avenger).toBeInZone('discard', context.player2);
            expect(context.consularSecurityForce).toBeInZone('discard', context.player3);
            expect(context.player2).toBeActivePlayer();
        });

        it('Rhydonium Detonation: two players may choose the same unit', async function () {
            await setup('rhydonium-detonation');
            const { context } = contextRef;

            context.player1.clickCard(context.rhydoniumDetonation);
            context.player1.clickCard(context.atst);
            context.player2.clickCard(context.atst);
            context.player3.clickPrompt('Choose nothing');

            expect(context.atst).toBeInZone('hand', context.player1);
            expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
            expect(context.player2).toBeActivePlayer();
        });

        it('Governor\'s Shuttle: each player\'s chosen unit is defeated', async function () {
            await setup('governors-shuttle');
            const { context } = contextRef;

            context.player1.clickCard(context.governorsShuttle);
            expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.avenger]);
            context.player2.clickCard(context.wampa);
            expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.consularSecurityForce]);
            context.player3.clickCard(context.battlefieldMarine);
            expect(context.player1).toBeAbleToSelectExactly([context.atst, context.pykeSentinel, context.governorsShuttle]);
            expect(context.wampa).toBeInZone('groundArena');
            context.player1.clickCard(context.pykeSentinel);

            expect(context.wampa).toBeInZone('discard', context.player2);
            expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
            expect(context.pykeSentinel).toBeInZone('discard', context.player1);
            expect(context.consularSecurityForce).toBeInZone('groundArena');
            expect(context.player2).toBeActivePlayer();
        });

        it('Wrecker: each player\'s chosen unit is dealt 3 damage', async function () {
            await setup('wrecker#wrecking-the-empire');
            const { context } = contextRef;

            context.player1.clickCard(context.wrecker);
            context.player2.clickCard(context.avenger);
            context.player3.clickCard(context.consularSecurityForce);
            expect(context.player1).toBeAbleToSelectExactly([context.atst, context.pykeSentinel, context.wrecker]);
            context.player1.clickCard(context.atst);

            expect(context.avenger.damage).toBe(3);
            expect(context.consularSecurityForce.damage).toBe(3);
            expect(context.atst.damage).toBe(3);
            expect(context.wampa.damage).toBe(0);
            expect(context.battlefieldMarine.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('includes a teammate in 2v2', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['time-of-crisis'], groundArena: ['atst'], hasInitiative: true },
                player2: { groundArena: ['wampa', 'pyke-sentinel'] },
                player3: { groundArena: ['battlefield-marine', 'consular-security-force'] },
                player4: { spaceArena: ['avenger#hunting-star-destroyer', 'cartel-spacer'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.timeOfCrisis);
            context.player1.clickCard(context.atst);
            context.player2.clickCard(context.pykeSentinel);
            expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.consularSecurityForce]);
            context.player3.clickCard(context.battlefieldMarine);
            context.player4.clickCard(context.avenger);

            expect(context.wampa.damage).toBe(3);
            expect(context.consularSecurityForce.damage).toBe(3);
            expect(context.cartelSpacer).toBeInZone('discard', context.player4);
            expect(context.battlefieldMarine.damage).toBe(0);
        });
    });
});
