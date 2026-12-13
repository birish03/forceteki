import { GiftKind } from '../../../server/game/bots/Deeds';
import { giftsInReach, giftsNamedIn, giftsOfferedIn } from '../../../server/game/bots/llm/Gifts';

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
    });

    const lines: [string, GiftKind[], GiftKind[]][] = [
        ['If I heal your base, will you leave me alone?', [GiftKind.Heal], [GiftKind.Heal]],
        ['I\'ll give you this credit', [GiftKind.Credit], [GiftKind.Credit]],
        ['What do you want? I could shield you, or let you draw.', [GiftKind.Shield, GiftKind.Card], [GiftKind.Shield, GiftKind.Card]],
        ['How should i give you a card to draw. What ability lets me do that', [GiftKind.Card], []],
        ['I don\'t have a heal', [GiftKind.Heal], []],
        ['Leave my Battle Droid alone, you hold all the cards', [], []],
    ];
    for (const [line, named, offered] of lines) {
        it(`are read from a chat line: "${line}"`, function () {
            expect(giftsNamedIn(line)).toEqual(jasmine.arrayWithExactContents(named));
            expect(giftsOfferedIn(line)).toEqual(jasmine.arrayWithExactContents(offered));
        });
    }
});
