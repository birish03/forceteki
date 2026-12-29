// "An opponent chooses a unit they control" (CR 11.4.2): the ability's player chooses which opponent, and that opponent
// is offered their own cards only. "Unless its controller ...": the controller of the chosen unit decides, and there is
// no opponent to choose first.
describe('Twin Suns "an opponent chooses a unit they control"', function () {
    integration(function (contextRef) {
        const player2 = { groundArena: ['pyke-sentinel', 'battlefield-marine'], spaceArena: ['cartel-spacer'] };
        const player3 = { groundArena: ['consular-security-force', 'wampa'], spaceArena: ['tieln-fighter'] };

        for (const { card, prop, options } of [
            { card: 'power-of-the-dark-side', prop: 'powerOfTheDarkSide', options: ['consularSecurityForce', 'wampa', 'tielnFighter'] },
            { card: 'avenger#hunting-star-destroyer', prop: 'avenger', options: ['consularSecurityForce', 'wampa', 'tielnFighter'] },
            { card: 'separatist-harbinger', prop: 'separatistHarbinger', options: ['consularSecurityForce', 'wampa', 'tielnFighter', 'p3Base'] },
        ]) {
            it(`${card} offers the chosen opponent only their own`, async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: [card], groundArena: ['atst'], hasInitiative: true },
                    player2,
                    player3,
                });
                const { context } = contextRef;

                context.player1.clickCard(context[prop]);
                context.player1.clickPrompt('player3');
                expect(context.player3).toBeAbleToSelectExactly(options.map((name) => (name === 'p3Base' ? context.player3.base : context[name])));
                context.player3.clickCard(context.wampa);
                context.ignoreUnresolvedActionPhasePrompts = true;
            });
        }

        it('Grand Admiral Thrawn captures only the chosen opponent\'s unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['grand-admiral-thrawn#grand-schemer'], hasInitiative: true },
                player2,
                player3,
            });
            const { context } = contextRef;

            context.player1.clickCard(context.grandAdmiralThrawn);
            context.player1.clickPrompt('player3');
            context.player3.clickPrompt('Choose a non-leader unit to be captured');
            expect(context.player3).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa, context.tielnFighter]);
            context.player3.clickCard(context.wampa);
            expect(context.wampa).toBeCapturedBy(context.grandAdmiralThrawn);
        });

        it('Jabba\'s Rancor offers the chosen opponent only their own ground units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['jabbas-rancor#snack-time'], hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3,
            });
            const { context } = contextRef;

            context.player1.clickCard(context.jabbasRancor);
            context.player1.clickCard(context.player2.base);
            context.player1.clickPrompt('player3');
            expect(context.player3).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa]);
            context.player3.clickCard(context.wampa);
            context.player1.clickPrompt('Trigger');
            expect(context.wampa).toBeInZone('discard', context.player3);
        });

        it('I Am Your Father asks the chosen unit\'s controller, with no opponent chosen first', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['i-am-your-father'], hasInitiative: true },
                player2,
                player3,
            });
            const { context } = contextRef;

            context.player1.clickCard(context.iAmYourFather);
            expect(context.player1).toBeAbleToSelectExactly([
                context.pykeSentinel, context.battlefieldMarine, context.cartelSpacer,
                context.consularSecurityForce, context.wampa, context.tielnFighter
            ]);
            context.player1.clickCard(context.pykeSentinel);
            expect(context.player2).toHaveExactPromptButtons(['Damage', 'Draw']);
            context.player2.clickPrompt('Damage');
            expect(context.pykeSentinel).toBeInZone('discard', context.player2);
        });

        it('A Precarious Predicament asks the chosen unit\'s controller', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['a-precarious-predicament'], hasInitiative: true },
                player2,
                player3,
            });
            const { context } = contextRef;

            context.player1.clickCard(context.aPrecariousPredicament);
            context.player1.clickCard(context.wampa);
            expect(context.player3).toHavePrompt('[Return] Wampa to your hand or player1 can [Play] It\'s Worse from their hand or resources for free');
            expect(context.player3).toHaveExactPromptButtons(['Return', 'Play']);
            context.player3.clickPrompt('Return');
            expect(context.wampa).toBeInZone('hand', context.player3);
        });

        it('Dedra Meero asks the chosen unit\'s controller', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'dedra-meero#not-wasting-time', hasInitiative: true },
                player2,
                player3,
            });
            const { context } = contextRef;

            context.player1.clickCard(context.dedraMeero);
            context.player1.clickPrompt('Choose an enemy unit. Its controller may deal 2 damage to it. If they don\'t, draw a card.');
            context.player1.clickCard(context.wampa);
            expect(context.player3).toHaveExactPromptButtons(['Damage', 'Draw']);
            context.player3.clickPrompt('Damage');
            expect(context.wampa.damage).toBe(2);
        });
    });
});
