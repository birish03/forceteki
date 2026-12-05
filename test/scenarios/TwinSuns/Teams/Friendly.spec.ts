// 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): player1 and player3 play player2 and player4. A teammate's cards in play are
// friendly (T4), but a player still attacks only with their own units, defeats only their own for Exploit (T5), and their
// teammate's hand and discard pile are never "yours" (T6).
describe('2v2 Twin Suns friendly cards', function () {
    integration(function (contextRef) {
        it('lets "friendly units" include the teammate\'s, never an enemy\'s (T4, In The Shadows)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['in-the-shadows'],
                    groundArena: ['attuned-fyrnock'],
                    hasInitiative: true,
                },
                player2: {
                    spaceArena: ['banking-clan-shuttle'],
                },
                player3: {
                    groundArena: ['8d8#daimyos-majordomo'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.inTheShadows);

            expect(context.player1).toBeAbleToSelectExactly([context.attunedFyrnock, context._8d8]);
            context.player1.clickCard(context.attunedFyrnock);
            context.player1.clickCard(context._8d8);
            context.player1.clickDone();

            expect(context.attunedFyrnock).toHaveExactUpgradeNames(['experience']);
            expect(context._8d8).toHaveExactUpgradeNames(['experience']);
            expect(context.bankingClanShuttle.isUpgraded()).toBeFalse();
        });

        it('gives a constant "other friendly units" bonus to the teammate\'s units too (T4, General Dodonna)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['general-dodonna#massassi-group-commander'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['battlefield-marine'],
                },
                player3: {
                    spaceArena: ['alliance-xwing'],
                },
            });
            const { context } = contextRef;

            expect(context.allianceXwing.getPower()).toBe(context.allianceXwing.printedPower + 1);
            expect(context.allianceXwing.getHp()).toBe(context.allianceXwing.printedHp + 1);
            expect(context.battlefieldMarine.getPower()).toBe(context.battlefieldMarine.printedPower);
            expect(context.battlefieldMarine.getHp()).toBe(context.battlefieldMarine.printedHp);
        });

        it('attacks only with the player\'s own units, even when "friendly units" may attack (T5, Mon Mothma)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['mon-mothma#clinging-to-hope'],
                    groundArena: [{ card: 'wampa', exhausted: true }],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['consular-security-force'],
                },
                player3: {
                    groundArena: ['atst'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.monMothma);

            expect(context.player1).toBeAbleToSelectExactly([context.wampa]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.consularSecurityForce);

            expect(context.consularSecurityForce.damage).toBe(4);
            expect(context.atst.exhausted).toBeFalse();
            expect(context.player2).toBeActivePlayer();
        });

        it('defeats only the player\'s own units for Exploit (T5, upstream ruling R15)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['geonosis-patrol-fighter'],
                    groundArena: ['battlefield-marine'],
                    hasInitiative: true,
                },
                player3: {
                    groundArena: ['wampa'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.geonosisPatrolFighter);
            context.player1.clickPrompt('Trigger Exploit');

            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickDone();

            expect(context.battlefieldMarine).toBeInZone('discard', context.player1);
            expect(context.wampa).toBeInZone('groundArena', context.player3);
        });

        it('lets a Pilot be played on the teammate\'s Vehicle, the player keeping the upgrade (T4, upstream ruling R36)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['academy-graduate'],
                    hasInitiative: true,
                },
                player2: {
                    spaceArena: ['restored-arc170'],
                },
                player3: {
                    spaceArena: ['alliance-xwing'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.academyGraduate);
            context.player1.clickPrompt('Play Academy Graduate with Piloting');

            expect(context.player1).toBeAbleToSelectExactly([context.allianceXwing]);
            context.player1.clickCard(context.allianceXwing);

            expect(context.allianceXwing).toHaveExactUpgradeNames(['academy-graduate']);
            expect(context.academyGraduate.controller).toBe(context.player1Object);
            expect(context.allianceXwing.controller).toBe(context.player3Object);
        });

        it('never treats the teammate\'s discard pile as "your discard pile" (T6, Rogue Squadron Skirmisher)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['rogue-squadron-skirmisher'],
                    discard: ['battlefield-marine'],
                    hasInitiative: true,
                },
                player2: {
                    discard: ['death-star-stormtrooper'],
                },
                player3: {
                    discard: ['alliance-xwing'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.rogueSquadronSkirmisher);
            context.player1.clickPrompt('Return a unit that costs 2 or less from your discard pile to your hand.');

            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);

            expect(context.battlefieldMarine).toBeInZone('hand', context.player1);
        });

        it('has the teammate discard from their own hand when each player discards (Smoke and Cinders)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['smoke-and-cinders', 'wampa', 'yoda#old-master'],
                    hasInitiative: true,
                },
                player2: {
                    hand: ['pyke-sentinel'],
                },
                player3: {
                    hand: ['battlefield-marine', 'alliance-xwing', 'atst'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.smokeAndCinders);

            expect(context.player3).toHavePrompt('Choose a card to discard for Smoke and Cinders\'s effect');
            expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.allianceXwing, context.atst]);
            context.player3.clickCard(context.atst);

            expect(context.atst).toBeInZone('discard', context.player3);
            expect(context.player3.handSize).toBe(2);
            expect(context.player1.handSize).toBe(2);
            expect(context.player2.handSize).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
