// Cards that used to read a single opponent, in three-player games: each now reaches every opponent, the opponent the
// player chooses, or the player tied to a target, as its text says (card notes in long-term-project-docs/twin-suns/card-test-needs).
describe('Twin Suns card sweep', function () {
    integration(function (contextRef) {
        it('Choose Sides exchanges control only with the chosen enemy unit\'s controller', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['choose-sides'], groundArena: ['battlefield-marine'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.chooseSides);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
            context.player1.clickCard(context.atst);

            expect(context.battlefieldMarine.controller).toBe(context.player3Object);
            expect(context.atst.controller).toBe(context.player1Object);
            expect(context.wampa.controller).toBe(context.player2Object);
        });

        it('The Clone Wars gives each opponent the full number of Battle Droids', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['the-clone-wars'], resources: 6, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.theCloneWars);
            context.player1.chooseListOption('2');

            expect(context.player1.findCardsByName('clone-trooper').length).toBe(2);
            expect(context.player2.findCardsByName('battle-droid').length).toBe(2);
            expect(context.player3.findCardsByName('battle-droid').length).toBe(2);
        });

        it('Execute Order 66 damages every player\'s Jedi, and each defeated Jedi\'s controller creates a Clone Trooper', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                // each Jedi is one 6-damage hit from defeat
                player1: { hand: ['execute-order-66'], resources: 6, groundArena: [{ card: 'jedi-guardian', damage: 2 }], hasInitiative: true },
                player2: { groundArena: ['jedi-temple-guards'] },
                player3: { groundArena: [{ card: 'jedi-guardian', damage: 2 }] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.executeOrder66);

            const [p1Guardian] = context.player1.findCardsByName('jedi-guardian');
            const [p3Guardian] = context.player3.findCardsByName('jedi-guardian');
            for (const [jedi, player] of [[p1Guardian, context.player1], [context.jediTempleGuards, context.player2], [p3Guardian, context.player3]]) {
                expect(jedi).toBeInZone('discard');
                expect(player.findCardsByName('clone-trooper').length).toBe(1);
            }
        });

        it('Savage Opress readies when the player has fewer units than any one opponent', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['savage-opress#monster'], resources: 9, hasInitiative: true },
                player2: {},
                player3: { groundArena: ['wampa', 'atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.savageOpress);

            expect(context.savageOpress.exhausted).toBeFalse();
        });

        it('Turbolaser Salvo damages every opponent\'s units in the chosen arena', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['turbolaser-salvo'], spaceArena: ['avenger#hunting-star-destroyer'], hasInitiative: true },
                player2: { spaceArena: ['black-sun-starfighter'] },
                player3: { spaceArena: ['imperial-interceptor'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.turbolaserSalvo);
            context.player1.clickPrompt('Space');
            context.player1.clickCard(context.avenger);

            expect(context.blackSunStarfighter).toBeInZone('discard');
            expect(context.imperialInterceptor).toBeInZone('discard');
            expect(context.avenger).toBeInZone('spaceArena');
        });

        it('Bo-Katan Kryze gives every opponent\'s units -3/-3', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['bokatan-kryze#alone'], resources: 20, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.bokatanKryze);
            // player2's Battlefield Marine is defeated, so Bo-Katan gives a friendly unit an Experience token
            context.player1.clickCard(context.bokatanKryze);

            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(context.wampa.getPower()).toBe(1);
            expect(context.wampa.getHp()).toBe(2);
        });

        it('Single Reactor Ignition damages each opponent\'s base once for each of their own defeated units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['single-reactor-ignition'], resources: 10, groundArena: ['atst'], hasInitiative: true },
                player2: { groundArena: ['wampa', 'battlefield-marine'] },
                player3: { spaceArena: ['alliance-xwing'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.singleReactorIgnition);

            expect(context.p1Base.damage).toBe(0);
            expect(context.p2Base.damage).toBe(2);
            expect(context.p3Base.damage).toBe(1);
        });

        it('Forced Pacification exhausts enemy units of any opponents', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['forced-pacification'], resources: 10, groundArena: ['battlefield-marine'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.forcedPacification);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickDone();

            expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.atst);
            context.player1.clickDone();

            expect(context.wampa.exhausted).toBeTrue();
            expect(context.atst.exhausted).toBeTrue();
        });

        it('Rash Action: only the opponent whose base was damaged discards', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['rash-action'], resources: 10, groundArena: ['battlefield-marine'], hasInitiative: true },
                player2: { hand: ['wampa'] },
                player3: { hand: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.rashAction);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);

            expect(context.p3Base.damage).toBe(4);
            expect(context.player3).toBeAbleToSelectExactly([context.atst]);
            context.player3.clickCard(context.atst);
            expect(context.atst).toBeInZone('discard');
            expect(context.wampa).toBeInZone('hand');
        });

        it('Never Tell Me the Odds asks which opponent\'s deck to discard from', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['never-tell-me-the-odds'], resources: 10, deck: ['wampa', 'wampa', 'wampa', 'wampa'], hasInitiative: true },
                player2: { deck: ['atst', 'atst', 'atst', 'atst'] },
                player3: { deck: ['battlefield-marine', 'battlefield-marine', 'battlefield-marine', 'battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.neverTellMeTheOdds);
            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
            context.player1.clickPrompt('player3');

            expect(context.player3.discard.length).toBe(3);
            expect(context.player2.discard.length).toBe(0);
            expect(context.player1.discard.length).toBe(4);
        });

        it('Annihilator searches only the defeated unit\'s controller\'s hand and deck', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['annihilator#tagges-flagship'], resources: 20, hasInitiative: true },
                player2: { hand: ['wampa'] },
                player3: { groundArena: ['wampa'], hand: ['wampa'], deck: ['wampa', 'atst'] },
            });
            const { context } = contextRef;
            const p3Wampa = context.player3.findCardByName('wampa', 'groundArena');
            const p3HandWampa = context.player3.findCardByName('wampa', 'hand');
            const p3DeckWampa = context.player3.findCardByName('wampa', 'deck');
            const p2HandWampa = context.player2.findCardByName('wampa', 'hand');

            context.player1.clickCard(context.annihilator);
            context.player1.clickCard(p3Wampa);
            expect(p3Wampa).toBeInZone('discard');

            // player3's hand is shown, and their Wampa discarded; then their deck is searched
            context.player1.clickDone();
            expect(p3HandWampa).toBeInZone('discard');
            context.player1.clickCardInDisplayCardPrompt(p3DeckWampa);
            context.player1.clickDone();
            expect(p3DeckWampa).toBeInZone('discard');
            expect(p2HandWampa).toBeInZone('hand');
        });
    });
});
