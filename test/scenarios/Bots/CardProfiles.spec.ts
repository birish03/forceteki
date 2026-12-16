import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { CardThreat, KeepValue, NEUTRAL_CARD_PROFILE } from '../../../server/game/bots/cardSense/CardProfile';
import { cardProfile, RESOURCE_SHIFT, resourceShift } from '../../../server/game/bots/cardSense/CardProfiles';
import type { IBoardScoreWeights } from '../../../server/game/bots/strategies/BoardScore';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';

// Bots (Track B, B6): the cards' profiles, which the local model read from their text once (scripts/bot-read-cards.js),
// and what the bots make of them: a unit's lasting abilities are worth something on the board, a card in hand is worth
// keeping or resourcing. Rancor Keeper and Superlaser Blast are among the prompt's worked examples, so their profiles
// are the examples' own, whatever the model reads.
describe('Card profiles', function () {
    it('give each card what the model read in its text, and a card it never read nothing beyond its stats', function () {
        expect(cardProfile('rancor-keeper').threat).toBe(CardThreat.Major);
        expect(cardProfile('superlaser-blast').keep).toBe(KeepValue.Key);
        expect(cardProfile('a-card-there-is-not')).toEqual(NEUTRAL_CARD_PROFILE);
    });

    integration(function (contextRef) {
        const botFor = (playerId: string, strategy: IBotStrategy) => new BotPlayer(contextRef.context.game, playerId, strategy, seedrandom('card-profiles'));

        /** Lets the bot answer until it has nothing left to answer */
        const playTurn = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
        };

        describe('read by Hard\'s board score', function () {
            /** Hard with the board score's weights for the profiles, defeating one of a Battlefield Marine and a Rancor Keeper */
            async function removeWithHardAsync(weights: Partial<IBoardScoreWeights>) {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['vanquish'],
                        leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                        resources: 10,
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['battlefield-marine', 'rancor-keeper'] },
                });
                const { context } = contextRef;
                playTurn(botFor(context.player1.player.id, new HardStrategy({ weights, lookAhead: 0 })));
                return context;
            }

            it('defeat the unit whose text makes it dangerous, though its stats are smaller', async function () {
                const context = await removeWithHardAsync({ cardThreat: 1 });

                expect(context.rancorKeeper).toBeInZone('discard');
                expect(context.battlefieldMarine).toBeInZone('groundArena');
            });

            // by its stats, a 3/3 is worth more than a 2/4
            it('and without them, the unit with the bigger stats', async function () {
                const context = await removeWithHardAsync({ cardThreat: 0 });

                expect(context.battlefieldMarine).toBeInZone('discard');
                expect(context.rancorKeeper).toBeInZone('groundArena');
            });
        });

        describe('read by Normal\'s choice of a resource', function () {
            /** Passes to the regroup phase and lets player1's bot resource; returns the names of the cards it resourced */
            async function resourceWithNormalAsync(cardProfiles: boolean): Promise<string[]> {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['superlaser-blast', 'daring-raid', 'wampa'], deck: ['tieln-fighter', 'tieln-fighter', 'tieln-fighter'], resources: 2 },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;
                context.moveToRegroupPhase();
                const before = new Set(context.player1.player.resources.map((card) => card.uuid));
                playTurn(botFor(context.player1.player.id, new RulesOfThumbStrategy({ cardProfiles })));
                context.player2.clickDone();
                context.player3.clickDone();
                return context.player1.player.resources.filter((card) => !before.has(card.uuid)).map((card) => card.internalName);
            }

            it('keep a card worth keeping, though it can\'t be played for several rounds', async function () {
                expect(await resourceWithNormalAsync(true)).toEqual(['daring-raid']);
            });

            it('and without them, early on, the card that can\'t be played for several rounds goes first', async function () {
                expect(await resourceWithNormalAsync(false)).toEqual(['superlaser-blast']);
            });
        });

        it('send a Plot or Smuggle card to the resources first, as it can still be played from there', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['armor-of-fortune', 'cassian-andor#rebellions-are-built-on-hope', 'wampa'] },
                player2: {},
            });
            const { context } = contextRef;

            expect(resourceShift(context.armorOfFortune)).toBe(RESOURCE_SHIFT[KeepValue.Resource]);
            expect(resourceShift(context.cassianAndor)).toBe(RESOURCE_SHIFT[KeepValue.Resource]);
            expect(resourceShift(context.wampa)).toBe(RESOURCE_SHIFT[cardProfile('wampa').keep]);
        });

        describe('read by Normal\'s mulligan', function () {
            /** What player1's bot answers to its opening hand: two cheap tricks to hold for the right moment, and four AT-STs */
            async function mulliganWithNormalAsync(profileMulligan: boolean): Promise<string> {
                await contextRef.setupTestAsync({
                    phase: 'setup',
                    player1: { deck: ['shoot-first', 'precision-fire', 'atst', 'atst', 'atst', 'atst'] },
                    player2: { deck: ['wampa', 'wampa', 'wampa', 'wampa', 'wampa', 'wampa'] },
                });
                const { context } = contextRef;
                context.selectInitiativePlayer(context.player1);
                return botFor(context.player1.player.id, new RulesOfThumbStrategy({ profileMulligan })).decide().label;
            }

            it('count as plays for the first turns only the cards to play as soon as they can be paid for', async function () {
                expect(await mulliganWithNormalAsync(true)).toBe('Mulligan');
            });

            it('and without them, any two cards it can pay for by then make a hand to keep', async function () {
                expect(await mulliganWithNormalAsync(false)).toBe('Keep');
            });
        });
    });
});
