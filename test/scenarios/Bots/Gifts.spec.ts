import { GiftKind } from '../../../server/game/bots/Deeds';
import { giftsAskedForIn, giftsInReach, giftsNamedIn, giftsOfferedIn } from '../../../server/game/bots/llm/Gifts';

// Track L (LLM bots), L4: what a player could really give another, from the cards' own text
describe('The gifts a player has a card for', function () {
    integration(function (contextRef) {
        const giftsOf = (seat: 'player1' | 'player2', options = {}) => (
            Object.fromEntries([...giftsInReach(contextRef.context[seat].player, options)].map(([gift, cards]) => [gift, cards.map((card) => card.title)]))
        );

        it('are those its cards on the table can still give someone else', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'count-dooku#offering-aid',
                    groundArena: [
                        'compassionate-senator',
                        // its When Played is over, and its Restore heals its own base
                        'coruscanti-spy', 'relic-scavenger',
                        { card: 'battlefield-marine', upgrades: ['ahsokas-lightsabers#dont-hurt-them'] },
                    ],
                    hand: ['mission-briefing'],
                },
                player2: { groundArena: ['yoda#old-master', 'wampa'], base: 'first-battle-memorial' },
            });
            expect(giftsOf('player1')).toEqual({
                [GiftKind.Unit]: ['Count Dooku'],
                [GiftKind.Heal]: ['Compassionate Senator', 'Count Dooku'],
                [GiftKind.Shield]: ['Ahsoka\'s Lightsabers'],
            });
            // nobody can promise what a unit does when it is defeated
            expect(giftsOf('player2')).toEqual({ [GiftKind.Experience]: ['First Battle Memorial'] });
        });

        it('are, for the bot itself, also those in its hand', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['mission-briefing', 'take-cover', 'drop-in', 'coruscanti-spy', 'the-client#dictated-by-discretion', 'backed-by-the-pykes'] },
            });
            expect(giftsOf('player1')).toEqual({});
            expect(giftsOf('player1', { withHand: true })).toEqual({
                [GiftKind.Card]: ['Mission Briefing'],
                [GiftKind.Shield]: ['Take Cover'],
                [GiftKind.Heal]: ['Take Cover', 'Coruscanti Spy'],
            });
        });

        it('are fewer for this phase, once a card is exhausted or its player has passed', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: { card: 'count-dooku#offering-aid', exhausted: true },
                    groundArena: [{ card: 'battlefield-marine', upgrades: ['ahsokas-lightsabers#dont-hurt-them'] }],
                    hand: ['mission-briefing'],
                    hasInitiative: true,
                },
                player2: { leader: 'count-dooku#offering-aid' },
            });
            const { context } = contextRef;
            expect(giftsOf('player1')[GiftKind.Unit]).toEqual(['Count Dooku']);
            expect(giftsOf('player1', { thisPhase: true, withHand: true })).toEqual({
                [GiftKind.Shield]: ['Ahsoka\'s Lightsabers'],
                [GiftKind.Card]: ['Mission Briefing'],
            });
            expect(giftsOf('player2', { thisPhase: true })).toEqual(giftsOf('player2'));

            context.player1.claimInitiative();
            expect(giftsOf('player1', { thisPhase: true, withHand: true })).toEqual({});
        });
    });

    const lines: [string, GiftKind[], GiftKind[]][] = [
        ['If I heal your base, will you leave me alone?', [GiftKind.Heal], [GiftKind.Heal]],
        ['I\'ll give you this credit', [GiftKind.Credit], [GiftKind.Credit]],
        ['What do you want? I could shield you, or let you draw.', [GiftKind.Shield, GiftKind.Card], [GiftKind.Shield, GiftKind.Card]],
        ['How should i give you a card to draw. What ability lets me do that', [GiftKind.Card], []],
        ['I don\'t have a heal', [GiftKind.Heal], []],
        ['If you don\'t attack me, I\'ll shield you', [GiftKind.Shield], [GiftKind.Shield]],
        ['I\'ll give you a credit if you don\'t kill my Wampa', [GiftKind.Credit], [GiftKind.Credit]],
        ['Leave my Battle Droid alone, you hold all the cards', [], []],
    ];
    for (const [line, named, offered] of lines) {
        it(`are read from a chat line: "${line}"`, function () {
            expect(giftsNamedIn(line)).toEqual(jasmine.arrayWithExactContents(named));
            expect(giftsOfferedIn(line)).toEqual(jasmine.arrayWithExactContents(offered));
        });
    }

    const requests: [string, GiftKind[]][] = [
        ['A Battle Droid has a cost. I require a Restore token from your base instead.', [GiftKind.Heal]],
        ['Give me a credit and I will shield you.', [GiftKind.Credit, GiftKind.Shield]],
        ['Let me draw a card. I will heal you for it.', [GiftKind.Card]],
        ['Not enough. Provide a card draw and a shield.', [GiftKind.Card, GiftKind.Shield]],
        ['I will provide the Battle Droid.', []],
        ['I will heal your base if you leave me alone.', []],
        ['The Restore counter is still open.', []],
    ];
    for (const [line, asked] of requests) {
        it(`are asked for in a chat line: "${line}"`, function () {
            expect(giftsAskedForIn(line)).toEqual(jasmine.arrayWithExactContents(asked));
        });
    }
});
