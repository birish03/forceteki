import * as fs from 'fs';
import * as path from 'path';
import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { DECK_PLANS } from '../../../server/game/bots/cardSense/DeckPlanData';
import { findDeckPlan } from '../../../server/game/bots/cardSense/DeckPlans';
import { playerDecks } from '../../../server/game/bots/PlayerDecks';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';
import { twinSunsPreconDecks } from '../../../server/game/bots/TwinSunsPrecons';

// Bots (Track B, B6): the plans of the decks the bots play (cardSense/DeckPlanData.ts), and what Normal makes of them when
// it reads them: which cards to resource first, and which opening hand to keep.
describe('Deck plans', function () {
    const jsonDir = path.join(__dirname, '../../json');
    const setCodes = JSON.parse(fs.readFileSync(path.join(jsonDir, '_setCodeMap.json'), 'utf8')) as Record<string, string>;
    const cardMap = JSON.parse(fs.readFileSync(path.join(jsonDir, '_cardMap.json'), 'utf8')) as { id: string; internalName: string }[];
    const internalNames = new Map(cardMap.map((card) => [card.id, card.internalName]));
    const internalName = (setCode: string) => internalNames.get(setCodes[setCode]);

    /** Tokens a plan may name: a deck gets them from its cards, or from another player's */
    const tokens = ['battle-droid'];

    it('cover each deck the bots play, naming its leaders and only its own cards', function () {
        const decks = [...twinSunsPreconDecks, ...playerDecks];
        expect(DECK_PLANS.length).toBe(decks.length);
        for (const deck of decks) {
            const leaders = [deck.leader, deck.secondleader].map((leader) => internalName(leader.id));
            const plan = findDeckPlan(leaders);
            expect(plan?.deckName).withContext(deck.metadata.name)
                .toBe(deck.metadata.name);
            if (!plan) {
                continue;
            }

            const cards = new Set([...leaders, ...deck.deck.map((entry) => internalName(entry.id)), ...tokens]);
            const named = [
                ...plan.early, ...plan.keep, ...plan.resourceFirst, ...plan.sacrifice, ...plan.combos.flatMap((combo) => combo.cards),
            ];
            expect(named.filter((card) => !cards.has(card))).withContext(plan.deckName)
                .toEqual([]);
            expect([plan.early.length, plan.keep.length, plan.resourceFirst.length].every((count) => count <= 8)).toBeTrue();
            expect(plan.sacrifice.length).toBeLessThanOrEqual(6);
            expect(plan.keep.filter((card) => plan.resourceFirst.includes(card))).withContext(plan.deckName)
                .toEqual([]);
        }
    });

    integration(function (contextRef) {
        const botFor = (strategy: IBotStrategy) => new BotPlayer(contextRef.context.game, contextRef.context.player1.player.id, strategy, seedrandom('deck-plans'));

        /** Lets the bot answer until it has nothing left to answer */
        const playTurn = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
        };

        describe('read by Normal\'s choice of a resource, for Krennic and Thrawn', function () {
            /** Passes to the regroup phase and lets player1's bot resource; returns the names of the cards it resourced */
            async function resourceWithAsync(strategy: IBotStrategy): Promise<string[]> {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'director-krennic#amidst-my-achievement',
                        secondLeader: 'grand-admiral-thrawn#how-unfortunate',
                        hand: ['eye-of-sion#delivered-from-exile', 'armor-of-fortune', 'wampa'],
                        deck: ['tieln-fighter', 'tieln-fighter', 'tieln-fighter'],
                        resources: 2,
                    },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;
                context.moveToRegroupPhase();
                const before = new Set(context.player1.player.resources.map((card) => card.uuid));
                playTurn(botFor(strategy));
                context.player2.clickDone();
                context.player3.clickDone();
                return context.player1.player.resources.filter((card) => !before.has(card.uuid)).map((card) => card.internalName);
            }

            it('resource a card to resource first (Armor of Fortune, a Plot card) and keep a card to keep (Eye of Sion)', async function () {
                expect(await resourceWithAsync(new RulesOfThumbStrategy({ deckPlans: true }))).toEqual(['armor-of-fortune']);
            });

            it('and so does Hard reading it, whose Normal resources for it', async function () {
                expect(await resourceWithAsync(new HardStrategy({ deckPlans: true }))).toEqual(['armor-of-fortune']);
            });

            it('without the plan, early on, the card that can\'t be played for several rounds goes first', async function () {
                expect(await resourceWithAsync(new RulesOfThumbStrategy())).toEqual(['eye-of-sion#delivered-from-exile']);
            });
        });

        describe('read by Normal\'s mulligan, for Krennic and Thrawn', function () {
            /** What player1's bot answers to an opening hand of three cheap cards its plan resources first, and three dear ones */
            async function mulliganWithAsync(deckPlans: boolean): Promise<string> {
                await contextRef.setupTestAsync({
                    phase: 'setup',
                    player1: {
                        leader: 'director-krennic#amidst-my-achievement',
                        secondLeader: 'grand-admiral-thrawn#how-unfortunate',
                        deck: ['senators-aide', 'common-cause', 'follow-me', 'devastator#hunting-the-rebellion', 'persecutor#fire-over-scarif', 'lawbringer#shadow-over-lothal'],
                    },
                    player2: { deck: ['wampa', 'wampa', 'wampa', 'wampa', 'wampa', 'wampa'] },
                    player3: { deck: ['wampa', 'wampa', 'wampa', 'wampa', 'wampa', 'wampa'] },
                });
                const { context } = contextRef;
                context.selectInitiativePlayer(context.player1);
                return botFor(new RulesOfThumbStrategy({ deckPlans })).decide().label;
            }

            it('count as plays for the first turns neither the cards to resource first nor the dear ones', async function () {
                expect(await mulliganWithAsync(true)).toBe('Mulligan');
            });

            it('and without it, any two cards it can pay for by then make a hand to keep', async function () {
                expect(await mulliganWithAsync(false)).toBe('Keep');
            });
        });
    });
});
