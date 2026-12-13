import { RegisteredCosmeticType } from '../../../server/utils/cosmetics/CosmeticsInterfaces';
import { captureState } from '../StateCapture';

describe('Render captures: Twin Suns board', function() {
    integration(function(contextRef) {
        it('a four-player board after an elimination, with counters claimed', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['open-fire', 'resupply'],
                    groundArena: [
                        { card: 'battlefield-marine', upgrades: ['academy-training'] },
                        { card: 'wampa', exhausted: true, damage: 1 },
                    ],
                    spaceArena: ['tieln-fighter'],
                    leader: 'darth-vader#dark-lord-of-the-sith',
                    secondLeader: 'grand-moff-tarkin#oversector-governor',
                    base: { card: 'kestro-city', damage: 8 },
                    resources: { readyCount: 3, exhaustedCount: 2 },
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['consular-security-force'],
                    // player1's marine attacks for 5 (3 + 2 from Academy Training), which eliminates player2
                    base: { card: 'administrators-tower', damage: 25 },
                },
                player3: {
                    hand: ['vanquish'],
                    groundArena: [{ card: 'frontier-atrt', upgrades: ['shield'] }],
                    spaceArena: ['alliance-xwing'],
                    leader: { card: 'iden-versio#inferno-squad-commander', deployed: true },
                    secondLeader: 'han-solo#audacious-smuggler',
                    base: { card: 'jedha-city', damage: 4 },
                    resources: 4,
                },
                player4: {
                    hand: ['pyke-sentinel', 'superlaser-blast', 'takedown'],
                    // two identical tokens, which the client stacks, and a third that the damage sets apart
                    groundArena: ['death-star-stormtrooper', 'clone-trooper', 'clone-trooper', { card: 'clone-trooper', damage: 1 }],
                    base: { card: 'echo-base', damage: 12 },
                    resources: 5,
                },
            });
            const { context } = contextRef;

            // the card backs and table backgrounds players chose (the server resolves them when the game starts); player2 kept the defaults
            const cosmetic = (type: RegisteredCosmeticType, name: string, title: string) =>
                ({ id: `${type}-${name}`, title, type, path: `/cosmetics/${type}s/${name}.0123456789.webp` });
            context.player1Object.user.cosmetics = {
                cardback: cosmetic(RegisteredCosmeticType.Cardback, 'darth-vader-law-sleeves', 'Darth Vader LAW Sleeves'),
                background: cosmetic(RegisteredCosmeticType.Background, 'chimera-playmat', 'Chimera Playmat'),
            };
            context.player3Object.user.cosmetics = {
                cardback: cosmetic(RegisteredCosmeticType.Cardback, 'wicket-hmw-sleeves', 'Wicket HMW Sleeves'),
                background: cosmetic(RegisteredCosmeticType.Background, 'sabine-wren-playmat', 'Sabine Wren Playmat'),
            };
            context.player4Object.user.cosmetics = {
                cardback: cosmetic(RegisteredCosmeticType.Cardback, 'cassian-sec-sleeves', 'Cassian SEC Sleeves'),
                background: cosmetic(RegisteredCosmeticType.Background, 'chimera-playmat', 'Chimera Playmat'),
            };

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);

            // player2 is out, so player3 acts next and claims Plan, which passes the turn to player4
            context.player3.clickPrompt('Claim Plan');
            // Plan draws a card, then puts a card from hand on the bottom of the deck
            context.player3.clickCard(context.vanquish);
            expect(context.player4).toBeActivePlayer();

            captureState(context.game, 'twinSunsBoard', ['player1', 'player2', 'spectator']);
        });

        it('a 2v2 board: player1 and player3 against player2 and player4, each seeing their teammate\'s hand, player2\'s base defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['open-fire', 'resupply'],
                    groundArena: ['battlefield-marine'],
                    spaceArena: ['tieln-fighter'],
                    leader: 'darth-vader#dark-lord-of-the-sith',
                    secondLeader: 'grand-moff-tarkin#oversector-governor',
                    base: { card: 'kestro-city', damage: 5 },
                    resources: 3,
                    hasInitiative: true,
                },
                player2: {
                    hand: ['takedown'],
                    groundArena: ['wampa'],
                    // the Marine's attack defeats it
                    base: { card: 'administrators-tower', damage: 27 },
                    resources: 3,
                },
                player3: {
                    hand: ['vanquish', 'pyke-sentinel'],
                    groundArena: [{ card: 'frontier-atrt', upgrades: ['shield'] }],
                    base: { card: 'jedha-city', damage: 2 },
                    resources: 3,
                },
                player4: {
                    hand: ['superlaser-blast'],
                    spaceArena: ['alliance-xwing'],
                    base: { card: 'echo-base', damage: 9 },
                    resources: 3,
                },
            });
            const { context } = contextRef;

            // player1 defeats player2's base and heals 5 from their own. player2 plays on (RULES.md T9), and it is their turn
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);
            expect(context.player2Object.baseDefeated).toBeTrue();
            expect(context.p1Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();

            captureState(context.game, 'twinSunsTeams', ['player1', 'player3', 'spectator']);
        });

        it('a three-player board in the action phase', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['open-fire'],
                    groundArena: ['battlefield-marine'],
                    spaceArena: ['tieln-fighter'],
                    leader: 'darth-vader#dark-lord-of-the-sith',
                    secondLeader: 'grand-moff-tarkin#oversector-governor',
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['wampa'],
                    base: { card: 'administrators-tower', damage: 6 },
                },
                player3: {
                    spaceArena: ['alliance-xwing'],
                    base: { card: 'jedha-city', damage: 2 },
                },
            });
            const { context } = contextRef;

            captureState(context.game, 'twinSunsBoard3p', ['player1']);
        });

        it('a three-player board with house rules: extra base HP, and the Credit and Restore counters', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                houseRules: { extraBaseHp: 5, creditCounter: true, restoreCounter: true },
                player1: {
                    groundArena: ['battlefield-marine'],
                    base: { card: 'kestro-city', damage: 3 },
                    hasInitiative: true,
                },
                player2: {
                    hand: ['open-fire'],
                    groundArena: ['wampa'],
                    // more than the base's printed 30 HP, less than its 35
                    base: { card: 'administrators-tower', damage: 31 },
                },
                player3: {
                    spaceArena: ['alliance-xwing'],
                    base: { card: 'jedha-city', damage: 2 },
                },
            });
            const { context } = contextRef;

            // the Credit counter gives player1 a Credit token and passes the turn; player2 must now claim a counter or act
            context.player1.clickPrompt('Claim Credit');
            expect(context.player2).toBeActivePlayer();

            captureState(context.game, 'twinSunsHouseRules', ['player2']);
        });
    });
});
