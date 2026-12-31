/**
 * "The first … you play each round / phase": counts what the player with the card has played, whoever owns the cards. An opponent's card
 * played from their discard pile is played by you, and what that opponent has played before doesn't use up your discount.
 */
describe('A discount on the first card you play', function () {
    integration(function (contextRef) {
        describe('applies to an opponent\'s unit you play, after that opponent has already played one:', function () {
            /** player2 plays Vanguard Infantry, then defeats Mother Talzin; player1 plays `unit` from player2's discard pile */
            const playStolenUnitAsync = async (player1: { groundArena?: any[]; base?: string }, unit: string, firstUnit = 'vanguard-infantry') => {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { ...player1, groundArena: ['mother-talzin#stealing-the-spirit', ...(player1.groundArena ?? [])] },
                    player2: { hand: [firstUnit, 'rivals-fall', unit], deck: ['wampa', 'wampa'], resources: 20, hasInitiative: true },
                });
                const { context } = contextRef;

                context.player2.clickCard(context.player2.findCardByName(firstUnit));
                context.player1.passAction();
                context.player2.clickCard(context.rivalsFall);
                context.player2.clickCard(context.motherTalzin);

                const stolen = context.player2.findCardByName(unit);
                context.player1.clickCardInDisplayCardPrompt(stolen);
                context.player1.clickCard(stolen);
                expect(stolen).toBeInZone('groundArena', context.player1);
            };

            it('Director Krennic (a unit with a When Defeated ability)', async function () {
                await playStolenUnitAsync({ groundArena: ['director-krennic#on-the-verge-of-greatness'] }, 'k2so#cassians-counterpart');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(3);
            });

            it('Malakili (a Creature unit)', async function () {
                await playStolenUnitAsync({ groundArena: ['malakili#loving-rancor-keeper'] }, 'blurrg', 'batcher#loyal-hound');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(2);
                contextRef.context.ignoreUnresolvedActionPhasePrompts = true;
            });

            it('Death Star Plans (any unit)', async function () {
                await playStolenUnitAsync({ groundArena: [{ card: 'battlefield-marine', upgrades: ['death-star-plans'] }] }, 'atst');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(4);
            });

            it('Origin Tree Shyyyo (the first of three units)', async function () {
                await playStolenUnitAsync({ groundArena: ['origin-tree-shyyyo'], base: 'origin-tree' }, 'atst');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(5);
            });
        });

        describe('applies to an opponent\'s upgrade you play, after that opponent has already played one:', function () {
            /** player2 plays Academy Training on Battlefield Marine, who is defeated; player1 plays it with A Fine Addition */
            const playStolenUpgradeAsync = async (unit: string, attachTo = unit) => {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'iden-versio#inferno-squad-commander', hand: ['a-fine-addition'], groundArena: [...new Set([unit, attachTo]), 'dinosaur-turtle'] },
                    player2: { hand: ['academy-training'], groundArena: ['battlefield-marine'], hasInitiative: true },
                });
                const { context } = contextRef;

                context.player2.clickCard(context.academyTraining);
                context.player2.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.dinosaurTurtle);
                context.player1.clickCard(context.battlefieldMarine);
                context.player2.passAction();

                context.player1.clickCard(context.aFineAddition);
                context.player1.clickCard(context.academyTraining);
                context.player1.clickCard(context.player1.findCardByName(attachTo));
                expect(context.player1.findCardByName(attachTo)).toHaveExactUpgradeNames(['academy-training']);
            };

            it('Congress of Malastare', async function () {
                await playStolenUpgradeAsync('congress-of-malastare');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(1);
            });

            it('Pit Droid Team', async function () {
                await playStolenUpgradeAsync('pit-droid-team', 'consular-security-force');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(1);
            });

            it('Guardian of the Whills', async function () {
                await playStolenUpgradeAsync('guardian-of-the-whills');
                expect(contextRef.context.player1.exhaustedResourceCount).toBe(1);
            });
        });

        it('Guardian of the Whills: an upgrade an opponent played on it doesn\'t count as your first', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['academy-training'], groundArena: ['guardian-of-the-whills'], leader: 'leia-organa#alliance-general' },
                player2: { hand: ['electrostaff'], hasInitiative: true },
            });
            const { context } = contextRef;

            context.player2.clickCard(context.electrostaff);
            context.player2.clickCard(context.guardianOfTheWhills);
            context.player1.clickCard(context.academyTraining);
            context.player1.clickCard(context.guardianOfTheWhills);
            expect(context.player1.exhaustedResourceCount).toBe(1);
        });

        it('Pit Droid Team: an upgrade you played on an enemy unit doesn\'t count as your first on another friendly unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['electrostaff', 'academy-training'], groundArena: ['pit-droid-team', 'battlefield-marine'], leader: 'leia-organa#alliance-general', resources: 20 },
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.electrostaff);
            context.player1.clickCard(context.wampa);
            context.player2.passAction();

            const exhausted = context.player1.exhaustedResourceCount;
            context.player1.clickCard(context.academyTraining);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.player1.exhaustedResourceCount).toBe(exhausted + 1);
        });

        it('Congress of Malastare: playing the same upgrade again is playing a second one', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['academy-training'], groundArena: ['congress-of-malastare'], leader: 'leia-organa#alliance-general', resources: 20 },
                player2: { hand: ['bamboozle'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.academyTraining);
            context.player1.clickCard(context.congressOfMalastare);
            expect(context.player1.exhaustedResourceCount).toBe(1);

            context.player2.clickCard(context.bamboozle);
            context.player2.clickCard(context.congressOfMalastare);
            expect(context.academyTraining).toBeInZone('hand', context.player1);

            context.player1.clickCard(context.academyTraining);
            context.player1.clickCard(context.congressOfMalastare);
            expect(context.player1.exhaustedResourceCount).toBe(3);
        });
    });
});
