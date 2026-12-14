import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import { addresseeOf, callNames, cleanChatLine, isPlainYes, lastRoundNamedIn, offersDeal, playersNamedIn, saysYesOutright } from '../../../server/game/bots/llm/ChatLines';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import { MAX_CHAT_REPLY_LENGTH } from '../../../server/game/bots/llm/Prompts';
import { describeTable } from '../../../server/game/bots/llm/TableDescriber';

// Track L (LLM bots), L4: whom a chat line is said to, and making a model's line fit to send
describe('The bots\' chat lines', function () {
    describe('say yes, or put a deal to someone', function () {
        const yes: [line: string, isPlain: boolean, isOutright: boolean][] = [
            ['Accepted. I will leave it alone if you leave me alone.', false, true],
            ['Deal, Ben. You take a swing at Cara, and I heal you.', false, true],
            ['I\'ll take that deal, Ben!', false, true],
            ['I accept if you leave my AT-ST alone.', false, false],
            ['Agreed. But I want a Shield for it.', false, false],
            ['A deal? Agreed?', false, false],
            ['ok deal', true, false],
            ['Sure, K-2SO!', true, false],
            ['you\'ve got a deal k2', true, false],
            ['sure, but only this round', false, false],
            ['yes please attack Ben', false, false],
            ['no deal', false, false],
        ];
        for (const [line, isPlain, isOutright] of yes) {
            it(`"${line}"`, function () {
                expect(isPlainYes(line, ['k2so', 'k2'])).toBe(isPlain);
                expect(saysYesOutright(line)).toBe(isOutright);
            });
        }

        const deals: [line: string, isDeal: boolean][] = [
            ['If you stop targeting my units, I\'ll keep off your base.', true],
            ['I won\'t touch your Wampa if you do the same for mine.', true],
            ['I will not attack Rex. In exchange, you attack Alice.', true],
            ['If you attack me again, I will come for you.', false],
            ['If you want to win, watch Alice.', false],
        ];
        for (const [line, isDeal] of deals) {
            it(`"${line}"`, function () {
                expect(offersDeal(line)).toBe(isDeal);
            });
        }
    });

    describe('are said to', function () {
        const speakers = [
            { playerId: 'k2', names: callNames({ name: 'K-2SO (bot)' } as any, getBotPersona(BotPersonaName.K2SO).nicknames) },
            { playerId: 'ig', names: callNames({ name: 'IG-88 (bot)' } as any, getBotPersona(BotPersonaName.IG88).nicknames) },
            { playerId: 'ben', names: callNames({ name: 'Ben Solo' } as any) },
            { playerId: 'order', names: callNames({ name: 'Order66' } as any) },
        ];

        const cases: [line: string, to: string | null][] = [
            ['K-2SO, want a truce?', 'k2'],
            ['k2so truce?', 'k2'],
            ['hey k2, leave my guy alone and I leave you alone', 'k2'],
            ['ok K 2SO deal', 'k2'],
            ['@IG-88 what would it cost me?', 'ig'],
            ['ig88 you are the only one who can kill that', 'ig'],
            ['Deal, Ben?', 'ben'],
            ['ben solo stop hitting me', 'ben'],
            ['order66: nice one', 'order'],
            // called on, with someone else in it
            ['K2, help me with Ben and I owe you one', 'k2'],
            ['if you go after Ben I leave you alone, IG-88', 'ig'],
            ['I will leave k2so alone if it leaves me alone', 'k2'],
            ['ben will you help me out', 'ben'],
            ['K-2SO is that a threat?', 'k2'],
            // about someone, to the others
            ['I think k2so is winning this', null],
            ['Ben is winning, somebody stop him', null],
            ['k2so\'s base is nearly gone', null],
            // for nobody, or for several
            ['anyone up for a truce?', null],
            ['Ben and K-2SO are ganging up', null],
            ['nice order you have there', null],
            ['big dig in the back', null],
        ];
        for (const [line, to] of cases) {
            it(`${to ?? 'nobody in particular'}: "${line}"`, function () {
                expect(addresseeOf(line, speakers)).toBe(to);
            });
        }

        it('everyone they name, in order', function () {
            expect(playersNamedIn('Ben and K-2SO are ganging up on Order66', speakers).map(({ playerId }) => playerId)).toEqual(['ben', 'k2', 'order']);
        });
    });

    describe('say how long a deal lasts, by the round', function () {
        const cases: [line: string, round: number | null][] = [
            ['k2, truce until the end of round 4?', 4],
            ['We have peace through Round 3.', 3],
            ['I leave you alone until round 12 is over', 12],
            // up to it, or to its end: for the model to make out
            ['truce until round 4', null],
            ['you hit me in round 2', null],
            ['truce until the end of the round?', null],
        ];
        for (const [line, round] of cases) {
            it(`${round ?? 'no round given'}: "${line}"`, function () {
                expect(lastRoundNamedIn(line)).toBe(round);
            });
        }
    });

    integration(function (contextRef) {
        const tableAsync = async () => {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['vanquish'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: {},
            });
            return describeTable(new BotBoardView(contextRef.context.game, contextRef.context.player1.player));
        };

        it('come without the model\'s handles, quotes and its own name before them', async function () {
            const table = await tableAsync();
            const wampa = [...table.handles.cards].find(([, card]) => card === contextRef.context.wampa)[0];
            const vanquish = [...table.handles.cards].find(([, card]) => card === contextRef.context.vanquish)[0];
            const clean = (line: string) => cleanChatLine(line, table, 'K-2SO');

            expect(clean('K-2SO (bot): "P2 player2, your U1 is in my way."'.replace('U1', wampa))).toBe('player2, your Wampa is in my way.');
            expect(clean(`P3's base is open, and ${wampa} Wampa is big.`)).toBe('player3\'s base is open, and Wampa is big.');
            expect(clean(`I hold ${vanquish} for you.`)).toBe('I hold a card in my hand for you.');
            expect(clean('My Vanquish waits for that Wampa.')).toBe('A card in my hand waits for that Wampa.');
            expect(clean('"Deal."')).toBe('Deal.');
            expect(clean('You have removed U99, and U98\'s upgrade.')).toBe('You have removed that unit, and that unit\'s upgrade.');
            expect(clean('player2: Your word is noted.')).toBe('player2. Your word is noted.');
            expect(clean('Keep {your} <b>word</b>.')).toBe('Keep your bword/b.');
            expect(clean('  " "  ')).toBeNull();
        });

        it('keep the name of L3-37, which starts as a leader\'s handle does', async function () {
            const table = await tableAsync();
            const leader = table.handles.cards.get('L3').title;
            const clean = (line: string) => cleanChatLine(line, table, 'K-2SO');
            expect(clean('Alice, take out L3-37\'s Gauntlet before L3 is deployed.')).toBe(`Alice, take out L3-37's Gauntlet before ${leader} is deployed.`);

            const players = new Map([...table.handles.players, ['P3', { name: 'L3-37 (bot)' } as any]]);
            const withL337 = { ...table, handles: { ...table.handles, players } };
            expect(cleanChatLine('L3 wants a truce.', withL337, 'K-2SO')).toBe('L3 wants a truce.');
            expect(cleanChatLine(`L3 ${leader} is next.`, withL337, 'K-2SO')).toBe(`${leader} is next.`);
        });

        it('call a player by their name, not by their leader\'s', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', hasInitiative: true },
                player2: { leader: 'director-krennic#amidst-my-achievement', secondLeader: 'grand-admiral-thrawn#how-unfortunate' },
                player3: {},
            });
            const { context } = contextRef;
            const table = describeTable(new BotBoardView(context.game, context.player1.player));
            const clean = (line: string) => cleanChatLine(line, table, 'player1');

            expect(clean('Greetings, Director. You want a truce?')).toBe('Greetings, player2. You want a truce?');
            expect(clean('I am watching you, Director, so behave.')).toBe('I am watching you, player2, so behave.');
            expect(clean('You call it a shortcut, Director Krennic!')).toBe('You call it a shortcut, player2!');
            expect(clean('Hello Admiral! Grand Admiral, your move.')).toBe('Hello player2! player2, your move.');
            // the leaders themselves, and its own
            for (const line of ['Tell your Director that I said hello.', 'I see Dooku, Krennic, and Thrawn.', 'Krennic, Thrawn and Dooku are all ready.', 'One more from me, Count.']) {
                expect(clean(line)).toBe(line);
            }
        });

        it('are cut at the end of a sentence when they go on too long', async function () {
            const table = await tableAsync();
            const line = cleanChatLine(`${'I will say this once, and I will say it plainly to all of you here. '.repeat(5)}`, table, 'K-2SO');
            expect(line.length).toBeLessThanOrEqual(MAX_CHAT_REPLY_LENGTH);
            expect(line.endsWith('here.')).toBeTrue();
        });

        it('lose what they say of a card in the bot\'s deck that nobody has seen', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { deck: ['mission-briefing', 'wampa', 'takedown', 'k2so#cassians-counterpart'], hasInitiative: true },
                player2: { groundArena: ['wampa'], discard: ['takedown'] },
                player3: {},
            });
            const { context } = contextRef;
            const table = describeTable(new BotBoardView(context.game, context.player1.player));
            const clean = (line: string) => cleanChatLine(line, table, 'K-2SO');
            expect(table.unseenTitles).toContain('Mission Briefing');
            expect(table.unseenTitles).not.toContain('Wampa');
            expect(table.unseenTitles).not.toContain('Takedown');
            expect(table.text).not.toContain('Mission Briefing');

            expect(clean('Use the Mission Briefing card. I am waiting.')).toBe('I am waiting.');
            expect(clean('Mission Briefing would do.')).toBeNull();
            expect(clean('Your Wampa may meet a Takedown. That was a mission briefing.')).toBe('Your Wampa may meet a Takedown. That was a mission briefing.');
        });

        it('are dropped when they are not fit to be said', async function () {
            const table = await tableAsync();
            expect(cleanChatLine('You are a fucking droid.', table, 'K-2SO')).toBeNull();
        });
    });
});
