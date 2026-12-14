import { DeedLog, GiftKind } from '../../../server/game/bots/Deeds';
import { Diplomat } from '../../../server/game/bots/llm/Diplomat';
import { DealExpiry, DealTermKind } from '../../../server/game/bots/llm/Deals';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import type { INegotiationAnswer, IPlanAnswer, IPlanUpdateAnswer, ITermAnswer } from '../../../server/game/bots/llm/Prompts';
import { NegotiationDecision, NO_GIFT, PlanStance, PromptKind, WHOLE_TABLE } from '../../../server/game/bots/llm/Prompts';
import { TableTalk } from '../../../server/game/bots/llm/TableTalk';
import { LlmRequestPriority } from '../../../server/utils/llm/LlmClient';
import { FakeLlmClient } from '../../helpers/server/FakeLlmClient';
import { TestScheduler } from '../../helpers/server/TestScheduler';

// Track L (LLM bots), L4: the bots' part in the table chat, with a model whose answers the spec writes
describe('A bot\'s table talk', function () {
    integration(function (contextRef) {
        type Seat = 'player1' | 'player2' | 'player3';

        /** player1 is the bot; player2 and player3 are people, unless told otherwise */
        const seatBot = (persona = BotPersonaName.K2SO, { people = ['player2', 'player3'] as Seat[], random = (): number => 0.99 } = {}) => {
            const { context } = contextRef;
            const client = new FakeLlmClient();
            const clock = new TestScheduler();
            const said: { text: string; to: string | null }[] = [];
            const typing: boolean[] = [];
            const errors: Error[] = [];
            const idOf = (seat: Seat) => context[seat].player.id;
            const nameOf = (id: string | null) => (['player1', 'player2', 'player3'] as const).find((seat) => idOf(seat) === id) ?? null;
            const diplomat = new Diplomat(context.game, idOf('player1'), getBotPersona(persona), client, clock, {
                say: (text, to) => said.push({ text, to: nameOf(to) }),
                onTypingChanged: (isTyping) => typing.push(isTyping),
                onError: (error) => errors.push(error),
            }, { people: people.map(idOf), random, deeds: new DeedLog(context.game) });

            const letRunAsync = () => new Promise<void>((resolve) => setImmediate(resolve));
            return {
                client, clock, diplomat, said, typing, errors,
                deals: () => diplomat.talk.dealsInWords,
                hear: (text: string, from: Seat = 'player2', to: Seat | null = 'player1') => diplomat.hear({ from: idOf(from), text, to: to && idOf(to) }),

                /** The model's answer to the line the bot is considering */
                answerAsync: async (answer: Partial<INegotiationAnswer> = {}) => {
                    // a plan the model was making gives way first
                    await letRunAsync();
                    await client.lastRequest.answerAsync({ understood: 'A line.', from: 'P2', to: 'P1', decision: NegotiationDecision.Talk, terms: [], reply: 'Noted.', ...answer });
                    await letRunAsync();
                },
                lastAsked: () => client.lastRequest.request.messages.map((message) => message.content).join('\n'),
                talkRequests: () => client.requests.filter(({ request }) => request.schemaName !== PromptKind.Plan && request.schemaName !== PromptKind.Update),
            };
        };

        const term = (by: string, subject: string, rest: Partial<ITermAnswer> = {}): ITermAnswer => ({
            by, kind: DealTermKind.NoAttack, subject, gift: NO_GIFT, afterGift: false, until: DealExpiry.EndOfRound, ...rest,
        });
        const truce = [term('P1', 'P2'), term('P2', 'P1')];
        const accept = { decision: NegotiationDecision.Accept, terms: truce, reply: 'Agreed.' };

        const setupTableAsync = () => contextRef.setupTestAsync({
            phase: 'action',
            player1: { groundArena: ['atst'], resources: 0, hasInitiative: true },
            player2: { groundArena: ['wampa'], hand: ['superlaser-blast', 'moment-of-peace'], resources: 10 },
            player3: { groundArena: ['consular-security-force'] },
        });

        describe('answering a person', function () {
            it('answers what is said to it, shows that it is writing, and asks the model before any plan', async function () {
                await setupTableAsync();
                const { client, hear, answerAsync, said, typing, lastAsked, errors } = seatBot();

                hear('Nice droid.');
                expect(client.requests.length).toBe(1);
                expect(client.lastRequest.request.priority).toBe(LlmRequestPriority.ChatReply);
                expect(lastAsked()).toContain('Nice droid.');
                expect(lastAsked()).not.toContain('Superlaser Blast');
                expect(typing).toEqual([true]);

                await answerAsync({ reply: 'There is a 97.6% chance that I am the nicest thing on this table.' });
                expect(said).toEqual([{ text: 'There is a 97.6% chance that I am the nicest thing on this table.', to: 'player2' }]);
                expect(typing).toEqual([true, false]);
                expect(errors).toEqual([]);
            });

            it('writes down a deal it accepts, says so at the end of its line, and keeps it', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { diplomat, hear, answerAsync, said, deals } = seatBot();
                const round = context.game.roundNumber;

                hear('Truce until the end of the round?');
                await answerAsync(accept);

                expect(said).toEqual([{ text: `Agreed. [Deal, to the end of round ${round}: player1 won't attack player2; player2 won't attack player1]`, to: 'player2' }]);
                expect(deals()).toEqual([`[Deal, to the end of round ${round}: player1 won't attack player2; player2 won't attack player1]`]);
                const onWampa = { path: [], score: 0, deeds: [{ eventId: 1, roundNumber: round, actionNumber: 1, kind: 'attack', by: context.player1.player.id, to: context.player2.player.id }] };
                expect(diplomat.dealKeeper.hasEnough([onWampa as any])).toBeFalse();
            });

            it('holds a deal to the round its words name, one round ahead at most, whatever the model writes down', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked } = seatBot();
                const round = contextRef.context.game.roundNumber;

                hear(`Truce until the end of round ${round + 1}?`);
                expect(lastAsked()).toContain(`endOfRound is the end of round ${round}, and nextRound the end of round ${round + 1}.`);
                await answerAsync(accept);
                expect(said[0].text).toContain(`[Deal, to the end of round ${round + 1}: `);

                hear(`And until the end of round ${round + 5}?`, 'player3');
                const withPlayer3 = [term('P1', 'P3'), term('P3', 'P1')];
                await answerAsync({ from: 'P3', decision: NegotiationDecision.Accept, terms: withPlayer3, reply: 'Very well.' });
                expect(said[1].text).toContain(`[Deal, to the end of round ${round + 1}: `);

                // its own terms last as long as its own line says
                hear(`No, until the end of round ${round + 1}`, 'player3');
                await answerAsync({ from: 'P3', decision: NegotiationDecision.Counter, terms: [term('P1', 'P3', { until: DealExpiry.NextRound })], reply: `Only to the end of round ${round}.` });
                expect(said[2].text).toContain(`[Offer, to the end of round ${round}: `);
            });

            it('makes an offer of its own, and has a deal when the other says yes to it', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals, lastAsked } = seatBot();

                hear('Leave my Wampa alone. I could give you a Credit.');
                const creditForPeace = [term('P1', 'U2', { afterGift: true }), term('P2', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Credit })];
                await answerAsync({ decision: NegotiationDecision.Counter, terms: creditForPeace, reply: 'For a Credit.' });
                expect(said[0].text).toMatch(/^For a Credit\. \[Offer, to the end of round \d+: player1 won't attack player2's Wampa, once the gift has come; player2 will give a Credit to player1\]$/);
                expect(deals()[0]).toContain('[Offer');

                hear('ok');
                expect(lastAsked()).toContain('You offered P2 player2');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [], reply: 'A pleasure.' });
                expect(said[1].text).toMatch(/^A pleasure\. \[Deal, .*player2 will give a Credit to player1\]$/);
                expect(deals().length).toBe(1);
            });

            it('may spare a leader not yet deployed', async function () {
                await setupTableAsync();
                const { hear, answerAsync, deals, lastAsked } = seatBot();
                hear('Leave my leader alone.');
                const [, leader, title] = (/^P2 player2[^\n]*: base[^]*?(L\d+) leader ([^,]+),/m).exec(lastAsked());
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [term('P1', leader)], reply: 'Fine.' });
                expect(deals()).toEqual([jasmine.stringContaining(`player1 won't attack player2's ${title}`)]);
            });

            it('makes no deal of a threat', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals, lastAsked } = seatBot();
                hear('Attack me again and I come for you.');
                const threat = { decision: NegotiationDecision.Counter, terms: [term('P1', 'P2', { kind: DealTermKind.Attack }), term('P2', 'P1')], reply: 'Try me.' };
                await answerAsync(threat);
                expect(lastAsked()).toContain('its terms hold nobody to anything.');
                await answerAsync(threat);
                expect(said).toEqual([{ text: 'Try me.', to: 'player2' }]);
                expect(deals()).toEqual([]);
            });

            it('waits for the gift whichever of the two promises the model marks', async function () {
                await setupTableAsync();
                const { hear, answerAsync, deals } = seatBot();
                hear('If I shield your AT-ST, will you kill player3\'s guard?');
                await answerAsync({
                    decision: NegotiationDecision.Accept,
                    terms: [term('P2', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Shield, afterGift: true }), term('P1', 'U3', { kind: DealTermKind.Defeat })],
                    reply: 'Deal.',
                });
                expect(deals()).toEqual([jasmine.stringMatching(/player2 will give a Shield to player1; player1 will go for the kill on player3's Consular Security Force, once the gift has come\]$/)]);
            });

            it('gives a reward a round more than what it is for', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said } = seatBot();
                const round = contextRef.context.game.roundNumber;

                hear('I will give you a Shield if you attack player3 this round.');
                const shieldForAttack = [term('P1', 'P3', { kind: DealTermKind.Attack }), term('P2', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Shield })];
                await answerAsync({ ...accept, terms: shieldForAttack });
                expect(said[0].text).toBe(`Agreed. [Deal: player1 will attack player3, to the end of round ${round}; player2 will give a Shield to player1, to the end of round ${round + 1}]`);
            });

            it('reads a gift as for the other side of the deal, and only some as for a unit', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said } = seatBot();
                const gift = (kind: GiftKind, to: string) => term('P2', to, { kind: DealTermKind.Give, gift: kind });

                for (const [given, inWords] of [
                    [gift(GiftKind.Credit, 'U3'), 'a Credit to player1'],
                    [gift(GiftKind.Credit, 'U1'), 'a Credit to player1'],
                    [gift(GiftKind.Shield, 'U1'), 'a Shield to player1\'s AT-ST'],
                ] as const) {
                    hear('What do you want for peace? I can give you a Credit or a Shield.');
                    await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P1', 'P2'), given], reply: 'This.' });
                    expect(said[said.length - 1].text).toContain(`player2 will give ${inWords}]`);
                }
            });

            it('asks for a gift only of someone with a card for it, and thinks again when it has asked for another', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], resources: 0, hasInitiative: true },
                    player2: { groundArena: ['compassionate-senator'], hand: ['mission-briefing'] },
                    player3: { groundArena: ['consular-security-force'] },
                });
                const { client, hear, answerAsync, said, deals, lastAsked } = seatBot();
                const forGift = (gift: GiftKind) => [term('P1', 'P2'), term('P2', 'P1', { kind: DealTermKind.Give, gift })];

                hear('What do you want for peace?');
                expect(lastAsked()).toMatch(/P2 player2 could give: heal \(U\d Compassionate Senator\)\./);
                expect(lastAsked()).toContain('P3 player3 has no card on the table that gives anyone anything.');
                expect(lastAsked()).not.toContain('Mission Briefing');

                await answerAsync({ decision: NegotiationDecision.Counter, terms: forGift(GiftKind.Card), reply: 'Let me draw a card.' });
                expect(said).toEqual([]);
                expect(client.requests.length).toBe(2);
                expect(lastAsked()).toContain('player2 has no card on the table that can give "card".');

                await answerAsync({ decision: NegotiationDecision.Counter, terms: forGift(GiftKind.Heal), reply: 'Heal my base.' });
                expect(said[0].text).toMatch(/^Heal my base\. \[Offer, .*player2 will heal player1\]$/);

                // when it insists, there is no deal
                hear('How should I give you a card?');
                for (const reply of ['Draw one for me.', 'Draw!']) {
                    await answerAsync({ decision: NegotiationDecision.Counter, terms: forGift(GiftKind.Card), reply });
                }
                expect(client.requests.length).toBe(4);
                expect(said.length).toBe(2);
                expect(said[1].text).toBe('I have run the numbers again. Nothing on this table makes that trade possible.');
                expect(deals().filter((deal) => deal.includes('card'))).toEqual([]);
            });

            it('promises no gift that it has no card for', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals, lastAsked } = seatBot();
                hear('Shield my Wampa and I leave you alone.');
                expect(lastAsked()).toContain('You have nothing to give.');
                const shieldForPeace = { ...accept, terms: [term('P2', 'P1'), term('P1', 'U2', { kind: DealTermKind.Give, gift: GiftKind.Shield })] };
                await answerAsync(shieldForPeace);
                expect(lastAsked()).toContain('you have no card on the table or in your hand that can give "shield".');
                await answerAsync({ decision: NegotiationDecision.Refuse, reply: 'I have no Shield to give.' });
                expect(said).toEqual([{ text: 'I have no Shield to give.', to: 'player2' }]);
                expect(deals()).toEqual([]);
            });

            it('asks again when it says yes to a deal and calls it an offer of its own', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked, deals } = seatBot();

                hear('Truce until the end of the round?');
                await answerAsync({ ...accept, decision: NegotiationDecision.Counter, reply: 'Agreement accepted. Do not waste it.' });
                expect(said).toEqual([]);
                expect(lastAsked()).toContain('you say yes in it, but your decision is to counter');
                await answerAsync(accept);
                expect(said.map(({ text }) => text)).toEqual([jasmine.stringMatching(/^Agreed\. \[Deal, /)]);
                expect(deals().length).toBe(1);

                // a yes with a condition is an offer
                hear('Leave my Wampa alone and I leave you alone?');
                await answerAsync({ ...accept, decision: NegotiationDecision.Counter, reply: 'I accept if you leave my AT-ST alone.' });
                expect(said.length).toBe(2);
            });

            it('asks again when it promises something that the deal doesn\'t say', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked } = seatBot();

                hear('Truce until the end of the round?');
                await answerAsync({ ...accept, terms: [term('P2', 'P1')], reply: 'I accept, and I will leave you alone.' });
                expect(said).toEqual([]);
                expect(lastAsked()).toContain('Write down your own part of the deal too');
                await answerAsync(accept);
                expect(said.map(({ text }) => text)).toEqual([jasmine.stringMatching(/^Agreed\. \[Deal, .*player1 won't attack player2/)]);

                // a gift for nothing is no such thing
                hear('I won\'t attack you this round.');
                await answerAsync({ ...accept, terms: [term('P2', 'P1')], reply: 'Noted with approval.' });
                expect(said.length).toBe(2);
            });

            it('asks again when it wants a gift that the deal has it give, or that isn\'t in the deal at all', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'count-dooku#offering-aid', hasInitiative: true },
                    player2: { leader: 'count-dooku#offering-aid' },
                    player3: {},
                });
                const { hear, answerAsync, said, lastAsked } = seatBot(BotPersonaName.IG88);
                const gift = (by: string, kind: GiftKind) => term(by, 'P1', { kind: DealTermKind.Give, gift: kind });
                const reply = 'A Battle Droid has a cost. I require a Restore token from your base instead.';

                hear('I won\'t attack your base this phase if you give me a battle droid');
                await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P2', 'P1'), gift('P1', GiftKind.Heal)], reply });
                expect(lastAsked()).toContain('you ask player2 for "heal" in it, but the terms have you give it to them.');
                await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P2', 'P1'), gift('P1', GiftKind.Unit), gift('P2', GiftKind.Heal)], reply });
                expect(said.map(({ text }) => text)).toEqual([jasmine.stringMatching(/Restore token.*player1 will give a token unit to player2.*player2 will heal player1/)]);

                hear('And for a truce?');
                await answerAsync({ ...accept, reply: 'Accepted. Give me a token too.' });
                expect(lastAsked()).toContain('you ask player2 for "unit" in it, but that is not among the terms.');
                await answerAsync({ decision: NegotiationDecision.Refuse, reply: 'Negative.' });

                // nor may it promise one that isn't there. To choose someone for a gift is to give it
                hear('If I leave you alone, what do I get?');
                const choose = (kind: GiftKind) => term('P1', 'P2', { kind: DealTermKind.ChoosePlayer, gift: kind });
                const promise = { decision: NegotiationDecision.Counter, reply: 'I will give you a Battle Droid.' };
                await answerAsync({ ...promise, terms: [term('P2', 'P1'), choose(GiftKind.Heal)] });
                expect(lastAsked()).toContain('you promise "unit" in it, but that is not among the terms.');
                await answerAsync({ ...promise, terms: [term('P2', 'P1'), choose(GiftKind.Unit)] });
                expect(said.slice(-1)[0].text).toMatch(/player1 will give a token unit to player2\]$/);
            });

            it('asks again when it promises a gift and makes no deal of it, unless it owes them one', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'count-dooku#offering-aid', hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { client, hear, answerAsync, said, lastAsked } = seatBot(BotPersonaName.IG88);
                const reply = 'I will give you the Battle Droid.';

                hear('Use your leader on me?');
                await answerAsync({ reply });
                expect(said).toEqual([]);
                expect(lastAsked()).toContain('you promise something in it, but make no deal of it');
                await answerAsync({ ...accept, terms: [term('P2', 'P1'), term('P1', 'P2', { kind: DealTermKind.Give, gift: GiftKind.Unit })], decision: NegotiationDecision.Counter, reply: 'For a truce.' });
                hear('Deal.');
                await answerAsync({ ...accept, terms: [term('P2', 'P1'), term('P1', 'P2', { kind: DealTermKind.Give, gift: GiftKind.Unit })] });

                const asked = client.requests.length;
                hear('So where is it?');
                await answerAsync({ reply });
                expect(client.requests.length).toBe(asked + 1);
                expect(said.slice(-1)[0].text).toBe(reply);
            });

            it('makes an offer of what it only talks about, when it writes down both sides of it', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals } = seatBot();
                hear('What would you want for a truce?');
                await answerAsync({ decision: NegotiationDecision.Clarify, terms: truce, reply: 'I require peace. In exchange, I will not target you.' });
                expect(said[0].text).toMatch(/\[Offer, to the end of round 1: player1 won't attack player2; player2 won't attack player1\]$/);
                hear('yes');
                await answerAsync({ decision: NegotiationDecision.Accept, reply: 'Agreed.' });
                expect(said[1].text).toMatch(/^Agreed\. \[Deal, /);
                expect(deals().length).toBe(1);

                // half of one is no offer
                hear('And if I hit you?');
                await answerAsync({ terms: [term('P1', 'P2')], reply: 'That would be unwise.' });
                expect(said[2].text).toBe('That would be unwise.');
            });

            for (const decision of [NegotiationDecision.Talk, NegotiationDecision.Counter, NegotiationDecision.Ignore]) {
                it(`takes a plain yes to its offer for a deal, as it was written, when the model answers it with "${decision}"`, async function () {
                    await setupTableAsync();
                    const { client, hear, answerAsync, said, deals } = seatBot();
                    hear('What do you want?');
                    await answerAsync({ decision: NegotiationDecision.Counter, terms: truce, reply: 'Peace.' });
                    const asked = client.requests.length;
                    hear('ok deal, player1!');
                    await answerAsync({ decision, terms: decision === NegotiationDecision.Counter ? [term('P2', 'P1')] : [], reply: decision === NegotiationDecision.Ignore ? '' : 'Excellent.' });
                    expect(client.requests.length).toBe(asked + 1);
                    expect(said[1].text).toMatch(/^(Excellent\. )?\[Deal, to the end of round 1: player1 won't attack player2; player2 won't attack player1\]$/);
                    expect(deals().length).toBe(1);
                });
            }

            it('asks again when it only talks of a deal, or of a gift the other can\'t give', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked } = seatBot();

                hear('What would you want for a truce?');
                await answerAsync({ reply: 'If you leave my units alone, I will leave your base alone.' });
                expect(lastAsked()).toContain('you put a deal to them in it, but write none down');
                await answerAsync({ reply: 'Provide a card draw.' });
                expect(said.length).toBe(1);

                hear('And what else?');
                await answerAsync({ reply: 'Provide a card draw.' });
                expect(lastAsked()).toContain('you ask for "card" in it, and player2 has no card on the table that can give it.');
                await answerAsync({ reply: 'Nothing else.' });
                expect(said[1].text).toBe('Nothing else.');
            });

            it('asks again when it says yes but makes no deal, or leaves their part out of its own offer', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked, deals } = seatBot();

                hear('Truce until the end of the round?');
                await answerAsync({ reply: 'Truce accepted. I will not target you.' });
                expect(lastAsked()).toContain('you say yes in it, but make no deal');
                await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P1', 'P2')], reply: 'I will spare you if you spare me.' });
                expect(said[0].text).toMatch(/\[Offer, .*\]$/);

                hear('And what do you want for that?');
                await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P1', 'P2')], reply: 'I will spare you if you spare me.' });
                expect(lastAsked()).toContain('you want something for it in it, and that is not among the terms.');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: truce, reply: 'A truce.' });
                expect(deals().length).toBe(1);

                // with a deal between them, to agree may well be only talk
                hear('Dooku is dangerous, right?');
                await answerAsync({ reply: 'Agreed. He is.' });
                expect(said[2].text).toBe('Agreed. He is.');
            });

            it('writes down what it is offered for its own part', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, lastAsked } = seatBot();
                hear('I\'ll give you a credit if you don\'t kill my Wampa');
                const spare = term('P1', 'U2');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [spare], reply: 'Fair.' });
                expect(lastAsked()).toContain('they offer you "credit" for it, and that is not among the terms.');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [spare, term('P2', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Credit })], reply: 'Fair.' });
                expect(said.map(({ text }) => text)).toEqual([jasmine.stringMatching(/^Fair\. \[Deal, .*player1 won't attack player2's Wampa; player2 will give a Credit to player1\]$/)]);
            });

            it('writes down a gift it tucks into another promise of theirs, but not one tucked into its own', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said } = seatBot();
                hear('I\'ll give you a credit if you leave my base alone');
                const spares = term('P1', 'P2', { gift: GiftKind.Credit });
                await answerAsync({ decision: NegotiationDecision.Counter, terms: [term('P2', 'P1', { gift: GiftKind.Credit }), spares], reply: 'And a truce.' });
                expect(said[0].text).toMatch(/\[Offer, .*player2 won't attack player1; player1 won't attack player2; player2 will give a Credit to player1\]$/);

                hear('Hm. I\'ll give you a credit if you leave my base alone, that\'s all');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [spares, term('P2', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Credit })], reply: 'Fine.' });
                expect(said[1].text).toMatch(/\[Deal, .*: player1 won't attack player2; player2 will give a Credit to player1\]$/);
            });

            it('promises a gift for the next round when its leader is exhausted', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: { card: 'count-dooku#offering-aid', exhausted: true }, hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { hear, answerAsync, said, lastAsked } = seatBot(BotPersonaName.IG88);
                hear('I leave you alone this round if you give me a battle droid');
                expect(lastAsked()).toMatch(/You could give, but not before next round: unit \(L\d Count Dooku\), heal \(L\d Count Dooku\)\./);
                await answerAsync({ ...accept, terms: [term('P2', 'P1'), term('P1', 'P2', { kind: DealTermKind.Give, gift: GiftKind.Unit })] });
                expect(said[0].text).toMatch(/\[Deal: player2 won't attack player1, to the end of round 1; player1 will give a token unit to player2, to the end of round 2\]$/);
            });

            it('is told who it is again, and how its last lines began, to word the next one differently', async function () {
                await setupTableAsync();
                const { client, hear, answerAsync, lastAsked } = seatBot();

                hear('Nice droid.');
                expect(client.lastRequest.request.messages.slice(-1)[0].content).toContain('HOW YOU TALK: You are K-2SO');
                expect(lastAsked()).not.toContain('Your last lines began');
                await answerAsync({ reply: 'My analysis indicates that you are right.' });
                hear('Who is winning?');
                expect(lastAsked()).toContain('Your last lines began "My analysis indicates that…": use none of their phrases again.');
            });

            it('speaks of no card of its own deck that nobody has seen', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], deck: ['mission-briefing', 'wampa', 'wampa'], resources: 0, hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { hear, answerAsync, said, lastAsked } = seatBot();
                hear('What ability lets me do that?');
                await answerAsync({ reply: 'Use the Mission Briefing card. I await your confirmation.' });
                expect(lastAsked()).toContain('Mission Briefing is a card of your own deck that nobody has seen');
                // its second answer is no better, so what is true of it
                await answerAsync({ reply: 'Play Mission Briefing. I am waiting.' });
                expect(said).toEqual([{ text: 'I am waiting.', to: 'player2' }]);
            });

            it('turns down, itself, a deal that goes against one it has', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals } = seatBot();
                hear('Truce?');
                await answerAsync(accept);

                hear('Hit player2 and I leave you alone.', 'player3');
                await answerAsync({ ...accept, from: 'P3', terms: [term('P1', 'P2', { kind: DealTermKind.Attack }), term('P3', 'P1')] });

                expect(said[1]).toEqual({ text: 'I can\'t agree to that. I already gave player2 my word, and I keep it.', to: 'player3' });
                expect(deals().length).toBe(1);
            });

            it('may agree to something else with the same player, which replaces what they had', async function () {
                await setupTableAsync();
                const { hear, answerAsync, deals } = seatBot();
                hear('Leave player3 alone for now.');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [term('P1', 'P3')], reply: 'Fine.' });
                hear('Actually, hit player3 and we have a truce.');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [term('P1', 'P3', { kind: DealTermKind.Attack }), ...truce], reply: 'Make up your mind.' });
                expect(deals()).toEqual([jasmine.stringMatching(/player1 will attack player3; player1 won't attack player2; player2 won't attack player1\]$/)]);
            });

            it('spares the other\'s unit when the model has missed the "don\'t" in what they ask', async function () {
                await setupTableAsync();
                const { hear, answerAsync, deals } = seatBot();
                hear('Don\'t kill my Wampa and I leave you alone.');
                await answerAsync({ decision: NegotiationDecision.Accept, terms: [term('P1', 'U2', { kind: DealTermKind.Defeat }), term('P2', 'P1')], reply: 'Agreed.' });
                expect(deals()).toEqual([jasmine.stringMatching(/player1 won't attack player2's Wampa; player2 won't attack player1\]$/)]);
            });

            it('knows an answer to what it has asked, without its name in it', async function () {
                await setupTableAsync();
                const { diplomat, client, hear, answerAsync, said, deals } = seatBot();
                const { context } = contextRef;
                const reply = (text: string) => diplomat.hear({ from: context.player2.player.id, text, to: null, mayBeReply: true });

                hear('Deal?');
                await answerAsync({ decision: NegotiationDecision.Clarify, reply: 'State your terms.' });
                reply('You leave me alone and I leave you alone');
                await answerAsync(accept);
                expect(said.length).toBe(2);
                expect(deals().length).toBe(1);

                // it has asked for nothing now: that was only talk, which its temper lets go by
                reply('lol');
                expect(client.requests.length).toBe(2);
            });

            it('can call a deal off when the other asks', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals, client } = seatBot();
                hear('Truce?');
                // it can't call off what it doesn't have
                expect(client.lastRequest.request.schema.safeParse({ understood: '', from: 'P2', to: 'P1', decision: NegotiationDecision.CallOff, terms: [], reply: '' }).success).toBeFalse();
                await answerAsync(accept);
                hear('Forget our deal.');
                await answerAsync({ decision: NegotiationDecision.CallOff, reply: 'Very well.' });
                expect(said[1].text).toBe('Very well. [Our deal is off]');
                expect(deals()).toEqual([]);
            });

            it('promises nothing it makes no sense to promise', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals } = seatBot();
                hear('Deal?');
                // its own unit, a gift of nothing, and player2 promising to spare itself
                const terms = [term('P1', 'U1'), term('P2', 'P1', { kind: DealTermKind.Give }), term('P2', 'P2')];
                await answerAsync({ ...accept, terms });
                await answerAsync({ ...accept, terms });
                expect(said).toEqual([{ text: 'Agreed. [No deal noted]', to: 'player2' }]);
                expect(deals()).toEqual([]);
            });

            it('keeps quiet when the line is not its business, and only talks when it is said to someone else', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said, deals, client } = seatBot();

                hear('Want to team up?', 'player2', null);
                await answerAsync({ ...accept, to: 'P3' });
                expect(said).toEqual([]);

                hear('Player3, shall we both hit player1?', 'player2', 'player3');
                expect(client.lastRequest.request.schema.safeParse({ understood: '', from: 'P2', to: 'P1', ...accept }).success).toBeFalse();
                await answerAsync({ to: 'P3', decision: NegotiationDecision.Talk, reply: 'I can hear you.' });
                expect(said).toEqual([{ text: 'I can hear you.', to: 'player2' }]);
                expect(deals()).toEqual([]);

                hear('gg?', 'player2', null);
                await answerAsync({ to: WHOLE_TABLE, decision: NegotiationDecision.Ignore, reply: '' });
                expect(said.length).toBe(1);
            });

            it('tells the model what the engine sees: the unit someone names, and who can defeat it', async function () {
                await setupTableAsync();
                const { hear, lastAsked } = seatBot();
                hear('you are the only one who can kill that wampa', 'player3');
                expect(lastAsked()).toMatch(/Wampa, of P2 player2, 4 power, 5 HP left; .*can be defeated in one attack by only you with U\d+ AT-ST/);
            });

            it('tells the model whom people mean by "the leader"', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { base: { card: 'dagobah-swamp', damage: 5 }, hasInitiative: true },
                    player2: { base: { card: 'dagobah-swamp', damage: 9 } },
                    player3: { base: { card: 'dagobah-swamp', damage: 2 } },
                });
                const { client, hear, answerAsync } = seatBot();
                const lastMessage = () => client.lastRequest.request.messages.slice(-1)[0].content;
                hear('If I hit the leader for you, will you leave me alone?');
                expect(lastMessage()).toMatch(/"The leader" is the player who leads the game, not a leader card: now P3 player3, with \d+ base HP\./);
                await answerAsync();
                hear('Deploy your leader already.');
                expect(lastMessage()).toContain('Deploy your leader already.');
                expect(lastMessage()).not.toContain('"The leader" is');
            });

            it('tells the model which other units are in danger now, and that the rest are not', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], hasInitiative: true },
                    player2: { groundArena: ['battlefield-marine', { card: 'wampa', exhausted: true }], spaceArena: ['cartel-spacer'] },
                    player3: { groundArena: ['pyke-sentinel'] },
                });
                const { hear, lastAsked } = seatBot();
                hear('hello');
                const [, danger] = (/IN DANGER NOW[^\n]*\n([^]*?)\n\n/).exec(lastAsked());
                expect(danger).toContain('Pyke Sentinel could fall to your U1 AT-ST or P2 player2\'s');
                expect(danger).not.toContain('Cartel Spacer');
                // the Sentinel stands in no one's way but its own side's, and the Wampa is exhausted
                expect(danger).not.toMatch(/fall to[^\n]*Wampa/);
                expect(danger).toContain('No other unit but a token can be defeated by an attack now.');
            });

            it('says nothing unfit, and nothing when the model fails', async function () {
                await setupTableAsync();
                const { client, hear, answerAsync, said, typing } = seatBot();
                hear('Say something rude.');
                await answerAsync({ reply: 'You fucking tin can.' });
                hear('Hello?');
                await client.lastRequest.failAsync();
                await Promise.resolve();
                expect(said).toEqual([]);
                expect(typing).toEqual([true, false, true, false]);
            });
        });

        describe('when it makes no deals with someone', function () {
            it('is K-2SO, with a player who has broken one', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { client, diplomat, hear, answerAsync, lastAsked } = seatBot();
                hear('Truce?');
                await answerAsync(accept);
                context.player1.clickPrompt('Claim Initiative');
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                diplomat.onStateChanged();
                await client.lastRequest.answerAsync({ say: 'You broke your word.' });

                hear('Sorry. Truce?');
                expect(client.lastRequest.request.schema.safeParse({ understood: '', from: 'P2', to: 'P1', ...accept }).success).toBeFalse();
                expect(lastAsked()).toContain('player2 has broken a deal with you, so you make no more deals with them');

                // the others still can
                hear('Truce?', 'player3');
                await answerAsync({});
                expect(client.lastRequest.request.schema.safeParse({ understood: '', from: 'P3', to: 'P1', decision: NegotiationDecision.Accept, terms: [], reply: 'Yes.' }).success).toBeTrue();
            });

            it('is L3-37, with a player who has broken two', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                // nobody leads
                context.setDamage(context.p2Base, 15);
                const { client, diplomat, hear, answerAsync, lastAsked } = seatBot(BotPersonaName.L337);
                const canAccept = () => client.lastRequest.request.schema.safeParse({ understood: '', from: 'P2', to: 'P1', ...accept }).success;
                for (const mayAccept of [true, true, false]) {
                    hear('Truce?');
                    expect(canAccept()).toBe(mayAccept);
                    if (!mayAccept) {
                        break;
                    }
                    await answerAsync(accept);
                    if (context.player1.hasPrompt('Choose an action')) {
                        context.player1.clickPrompt('Claim Initiative');
                    }
                    context.player2.clickCard(context.wampa);
                    context.player2.clickCard(context.p1Base);
                    diplomat.onStateChanged();
                    await client.lastRequest.answerAsync({ say: 'Really?' });
                    context.readyCard(context.wampa);
                    if (context.player3.hasPrompt('Choose an action')) {
                        context.player3.clickPrompt('Claim Blast');
                    }
                }
                expect(lastAsked()).toContain('player2 has broken 2 deals with you');
            });

            it('is L3-37, with whoever leads: it drops the deal it has with them, before it makes another move', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], hasInitiative: true },
                    player2: { base: { card: 'echo-base', damage: 5 } },
                    player3: { base: { card: 'echo-base', damage: 3 } },
                });
                const { context } = contextRef;
                context.setDamage(context.p1Base, 4);
                const { client, diplomat, hear, answerAsync, said, deals, lastAsked } = seatBot(BotPersonaName.L337);
                hear('Truce?');
                await answerAsync(accept);
                expect(deals().length).toBe(1);
                diplomat.onStateChanged();
                expect(deals().length).toBe(1);

                context.setDamage(context.p3Base, 10);
                context.setDamage(context.p2Base, 0);
                diplomat.onStateChanged();
                expect(deals()).toEqual([]);
                expect(said[1]).toEqual({ text: 'Well, look at that: player2 is on top now, so our deal is off. Nothing personal, player2. I root for the underdog.', to: 'player2' });

                hear('Come on, truce?');
                expect(client.lastRequest.request.schema.safeParse({ understood: '', from: 'P2', to: 'P1', ...accept }).success).toBeFalse();
                expect(lastAsked()).toContain('player2 leads, and you make no deals with whoever leads');
            });
        });

        describe('so that nobody can flood it', function () {
            it('answers one line at a time, and forgets the oldest when too many wait', async function () {
                await setupTableAsync();
                const { client, hear, answerAsync, lastAsked } = seatBot();
                for (const text of ['line one', 'line two', 'line three', 'line four', 'line five']) {
                    hear(text);
                }
                expect(client.requests.length).toBe(1);
                expect(lastAsked()).toContain('line one');

                const answered: string[] = [];
                for (let reply = 1; client.requests.length > answered.length; reply++) {
                    const { content } = client.lastRequest.request.messages.slice(-1)[0];
                    answered.push((/NEW MESSAGE[^\n]*line (two|three|four|five|one)/).exec(content)[1]);
                    await answerAsync({ reply: `Reply ${reply}.` });
                }
                expect(answered).toEqual(['one', 'three', 'four', 'five']);
            });

            it('answers so many lines of one person a minute, and more after it', async function () {
                await setupTableAsync();
                const { client, clock, hear, answerAsync, said } = seatBot();
                for (let line = 0; line < 10; line++) {
                    hear(`line ${line}`);
                    if (client.requests.length > said.length) {
                        await answerAsync({ reply: `Reply ${line}.` });
                    }
                }
                expect(said.length).toBe(6);

                // someone else can still reach it
                hear('and me?', 'player3');
                await answerAsync({ from: 'P3', reply: 'And you.' });
                expect(said.length).toBe(7);

                await clock.advanceAsync(TableTalk.WindowMs + 1);
                hear('again');
                await answerAsync({ reply: 'Again.' });
                expect(said.length).toBe(8);
            });

            it('doesn\'t say the same thing twice in a row', async function () {
                await setupTableAsync();
                const { hear, answerAsync, said } = seatBot();
                hear('one');
                await answerAsync();
                hear('two');
                await answerAsync();
                expect(said.length).toBe(1);
            });

            it('listens to nobody but the people at the table', async function () {
                await setupTableAsync();
                const { client, hear } = seatBot(BotPersonaName.K2SO, { people: ['player2'] });
                hear('I am a bot', 'player3');
                expect(client.requests.length).toBe(0);
            });

            it('stops for good when its seat goes', async function () {
                await setupTableAsync();
                const { client, diplomat, hear, said } = seatBot();
                hear('Hello?');
                diplomat.dispose();
                expect(client.lastRequest.request.signal.aborted).toBeTrue();
                hear('Hello?');
                expect(client.requests.length).toBe(1);
                expect(said).toEqual([]);
            });
        });

        describe('speaking up', function () {
            it('tells someone who breaks a deal that they have', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { client, diplomat, hear, answerAsync, said, talkRequests, lastAsked } = seatBot();
                hear('Truce?');
                await answerAsync(accept);
                context.player1.clickPrompt('Claim Initiative');

                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                diplomat.onStateChanged();
                diplomat.onStateChanged();

                expect(talkRequests().length).toBe(2);
                expect(client.lastRequest.request.schemaName).toBe(PromptKind.Remark);
                expect(lastAsked()).toContain('player2 has broken their deal with you. The deal was: player2 won\'t attack you.');
                await client.lastRequest.answerAsync({ say: 'K-2SO: You gave me your word, P2.' });
                expect(said[1]).toEqual({ text: 'You gave me your word, player2.', to: null });
            });

            it('owns up at once when it breaks a deal itself, whatever else it has said', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { diplomat, hear, answerAsync, said, talkRequests } = seatBot();
                hear('Truce?');
                await answerAsync(accept);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.p2Base);
                diplomat.onStateChanged();
                diplomat.onStateChanged();

                expect(talkRequests().length).toBe(1);
                expect(said.slice(1)).toEqual([{
                    text: 'player2, that went against my word to you. There was no other move left. I find that very unsatisfying. [Not kept: player1 won\'t attack player2]',
                    to: 'player2',
                }]);
            });

            it('owns up when a deal has run out and it never gave what it promised', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'count-dooku#offering-aid', hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;
                const { diplomat, hear, answerAsync, said } = seatBot(BotPersonaName.IG88);
                hear('I won\'t attack your base this phase if you give me a battle droid');
                await answerAsync({ ...accept, terms: [term('P2', 'P1'), term('P1', 'P2', { kind: DealTermKind.Give, gift: GiftKind.Unit })] });
                context.moveToNextActionPhase();
                diplomat.onStateChanged();

                expect(said.slice(1)).toEqual([{
                    text: 'Contract with player2: expired, not delivered. Record it as my breach. [Not kept: player1 will give a token unit to player2]',
                    to: 'player2',
                }]);
            });

            for (const [mood, random, remarks] of [['has a word about a board wipe', 0.49, 1], ['lets a board wipe go, when its temper does', 0.51, 0]] as const) {
                it(mood, async function () {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        player1: { groundArena: ['wampa', 'battlefield-marine'] },
                        player2: { hand: ['single-reactor-ignition'], resources: 20, hasInitiative: true },
                        player3: {},
                    });
                    const { context } = contextRef;
                    const { diplomat, talkRequests } = seatBot(BotPersonaName.K2SO, { random: () => random });
                    context.player2.clickCard(context.singleReactorIgnition);
                    diplomat.onStateChanged();
                    diplomat.onStateChanged();

                    expect(talkRequests().length).toBe(remarks);
                    for (const { request } of talkRequests()) {
                        expect(request.messages.map((message) => message.content).join('\n'))
                            .toContain('player2 has removed your Wampa and Battlefield Marine with Single Reactor Ignition');
                    }
                });
            }

            it('is not put out by an ordinary attack', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { diplomat, talkRequests } = seatBot(BotPersonaName.L337, { random: () => 0 });
                context.player1.clickPrompt('Claim Initiative');
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                diplomat.onStateChanged();
                expect(talkRequests().length).toBe(0);
            });
        });

        describe('offering a deal', function () {
            const plan = (proposal: IPlanAnswer['proposal']): IPlanAnswer => ({
                read: 'Player 2 leads.',
                players: { P2: { why: 'Leads.', stance: PlanStance.Rival }, P3: { why: 'Behind.', stance: PlanStance.Neutral } },
                protect: [], focus: [], play: [], hold: [], proposal,
            });
            const update = (proposal: IPlanAnswer['proposal']): IPlanUpdateAnswer => ({ news: 'Nothing.', players: [], protect: null, focus: null, play: null, hold: null, proposal });
            const planAsync = async ({ diplomat, clock }: ReturnType<typeof seatBot>) => {
                contextRef.context.game.actionNumber++;
                diplomat.onStateChanged();
                await clock.advanceAsync(Diplomat.PlanDelayMs);
            };

            it('says what the plan proposes and to whom, once, and has a deal when they agree', async function () {
                await setupTableAsync();
                const seat = seatBot(BotPersonaName.L337, { random: () => 0 });
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(plan({ to: 'P3', say: 'Let us stop the one on top.', terms: [term('P1', 'P3'), term('P3', 'P1')] }));

                expect(seat.said.length).toBe(1);
                // everyone reads the chat, so it says whom it is to
                expect(seat.said[0].text).toMatch(/^player3: Let us stop the one on top\. \[Offer, to the end of round \d+: player1 won't attack player3; player3 won't attack player1\]$/);
                expect(seat.said[0].to).toBe('player3');

                // one offer a round: it isn't even asked for one when it puts its plan right
                await planAsync(seat);
                const { schema } = seat.client.lastRequest.request;
                expect(Object.keys(schema.parse(update(null)))).not.toContain('proposal');

                seat.hear('sure', 'player3');
                await seat.answerAsync({ from: 'P3', decision: NegotiationDecision.Accept, reply: 'Solidarity!' });
                expect(seat.deals()).toEqual([jasmine.stringMatching(/^\[Deal, .*player1 won't attack player3; player3 won't attack player1\]$/)]);
            });

            it('promises nothing to the whole table', async function () {
                await setupTableAsync();
                const seat = seatBot(BotPersonaName.L337, { random: () => 0 });
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(plan({ to: WHOLE_TABLE, say: 'I hit nobody who leaves me alone.', terms: [term('P1', 'P3')] }));
                expect(seat.said).toEqual([]);
            });

            it('doesn\'t offer something for nothing', async function () {
                await setupTableAsync();
                const seat = seatBot(BotPersonaName.L337, { random: () => 0 });
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(plan({ to: 'P3', say: 'I leave you alone, player3.', terms: [term('P1', 'P3')] }));
                expect(seat.said).toEqual([]);
            });

            it('offers no deal for a gift that nobody has a card for', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], hasInitiative: true },
                    player2: {},
                    player3: { groundArena: ['compassionate-senator'] },
                });
                const forHeal = (to: string) => plan({ to, say: 'Heal me and you are safe.', terms: [term('P1', to), term(to, 'P1', { kind: DealTermKind.Give, gift: GiftKind.Heal })] });

                const seat = seatBot(BotPersonaName.L337, { random: () => 0 });
                await planAsync(seat);
                const { schema } = seat.client.lastRequest.request;
                expect(schema.safeParse(forHeal('P3')).success).toBeTrue();
                expect(schema.safeParse(plan({ to: 'P3', say: 'A card!', terms: [term('P3', 'P1', { kind: DealTermKind.Give, gift: GiftKind.Card })] })).success).toBeFalse();
                await seat.client.lastRequest.answerAsync(forHeal('P2'));
                expect(seat.said).toEqual([]);

                // nor asks for one in its words alone
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(update({ to: 'P3', say: 'Let me draw a card and you are safe.', terms: [term('P1', 'P3'), term('P3', 'P1')] }));
                expect(seat.said).toEqual([]);

                // nor for one that its terms don't say, though they have the card
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(update({ to: 'P3', say: 'Heal me and you are safe.', terms: [term('P1', 'P3'), term('P3', 'P1')] }));
                expect(seat.said).toEqual([]);

                // nor with no terms at all
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(update({ to: 'P3', say: 'If you spare my Wampa, I will spare yours.', terms: [] }));
                expect(seat.said).toEqual([]);

                // nor for a kill that they have no unit for
                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(update({ to: 'P2', say: 'Kill that Senator.', terms: [term('P2', 'U2', { kind: DealTermKind.Defeat }), term('P1', 'P2')] }));
                expect(seat.said).toEqual([]);

                await planAsync(seat);
                await seat.client.lastRequest.answerAsync(update(forHeal('P3').proposal));
                expect(seat.said).toEqual([{ text: jasmine.stringMatching(/player3 will heal player1\]$/), to: 'player3' }]);
            });

            it('asks for no proposal when the bot is not in the mood, or there is nobody to make one to', async function () {
                await setupTableAsync();
                for (const seat of [seatBot(BotPersonaName.L337, { random: () => 0.99 }), seatBot(BotPersonaName.L337, { random: () => 0, people: [] })]) {
                    await planAsync(seat);
                    await seat.client.lastRequest.answerAsync(plan({ to: 'P3', say: 'Truce?', terms: [] }));
                    expect(seat.said).toEqual([]);
                }
            });
        });
    });
});
