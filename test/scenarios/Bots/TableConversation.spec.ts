import seedrandom from 'seedrandom';
import { z } from 'zod';
import { Diplomat } from '../../../server/game/bots/llm/Diplomat';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import type { IPlanAnswer, IPlanUpdateAnswer } from '../../../server/game/bots/llm/Prompts';
import { PlanStance, PromptKind } from '../../../server/game/bots/llm/Prompts';
import type { IQuestion } from '../../../server/game/bots/llm/TableConversation';
import { TableConversation } from '../../../server/game/bots/llm/TableConversation';
import { LlmFailure, LlmRequestPriority, LlmRole } from '../../../server/utils/llm/LlmClient';
import { FakeLlmClient } from '../../helpers/server/FakeLlmClient';
import { TestScheduler } from '../../helpers/server/TestScheduler';

// Track L (LLM bots), L4b: one bot's running conversation with its model
describe('A bot\'s conversation with its model', function () {
    integration(function (contextRef) {
        const letRunAsync = () => new Promise<void>((resolve) => setImmediate(resolve));
        const noNotes = { threats: [], exposed: [], gifts: [], treatment: [], deals: [] };

        const converse = () => {
            const client = new FakeLlmClient();
            const errors: Error[] = [];
            const conversation = new TableConversation({
                game: contextRef.context.game,
                playerId: contextRef.context.player1.player.id,
                client,
                systemPrompt: () => 'You are a droid.',
                notes: () => noNotes,
                onError: (error) => errors.push(error),
            });
            const question = (task: string, rest: Partial<IQuestion<{ say: string }>> = {}): IQuestion<{ say: string }> => ({
                compose: () => ({ kind: PromptKind.Remark, task, schema: z.object({ say: z.string() }), maxTokens: 100 }),
                priority: LlmRequestPriority.Plan,
                temperature: 0,
                ...rest,
            });
            const lastMessages = () => client.lastRequest.request.messages;
            return { client, errors, conversation, question, lastMessages };
        };

        const setupTableAsync = () => contextRef.setupTestAsync({
            phase: 'action',
            player1: { hand: ['atst'], groundArena: ['wampa'], hasInitiative: true },
            player2: { hand: ['vanquish'], groundArena: ['battlefield-marine', 'pyke-sentinel'] },
            player3: {},
        });

        it('opens with the whole table, and goes on with only what has changed, under the same handles', async function () {
            await setupTableAsync();
            const { context } = contextRef;
            const { client, conversation, question, lastMessages } = converse();

            const first = conversation.askAsync(question('What now?'));
            expect(lastMessages().map(({ role }) => role)).toEqual([LlmRole.System, LlmRole.User]);
            const opening = lastMessages()[1].content;
            expect(opening).toContain('UNITS IN PLAY');
            expect(opening.endsWith('What now?')).toBeTrue();
            const marine = (/(U\d+) P2 player2's Battlefield Marine/).exec(opening)[1];
            const sentinel = (/(U\d+) P2 player2's Pyke Sentinel/).exec(opening)[1];
            await client.lastRequest.answerAsync({ say: 'I wait.' });
            const reply = await first;
            expect(reply.result.ok).toBeTrue();
            expect(reply.table.handles.cards.get(marine)).toBe(context.battlefieldMarine);

            // player1's Wampa defeats the Sentinel
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.pykeSentinel);
            const second = conversation.askAsync(question('And now?'));
            expect(lastMessages().slice(0, 2)
                .map(({ content }) => content)).toEqual(['You are a droid.', opening]);
            expect(lastMessages()[2]).toEqual({ role: LlmRole.Assistant, content: '{"say":"I wait."}' });
            const news = lastMessages()[3].content;
            expect(news).toMatch(/^SINCE THEN \(game log, oldest first\)\n[^]*player1 attacks Pyke Sentinel with Wampa/);
            expect(news).toMatch(/U\d+ P1 player1's Wampa[^\n]*2 damage[^\n]*exhausted/);
            expect(news).toContain(`${sentinel} Pyke Sentinel is no longer in play.`);
            expect(news).not.toContain('Battlefield Marine');
            expect(news).not.toContain('UNITS IN PLAY');
            expect(news).not.toContain('Vanquish');
            expect(news.endsWith('And now?')).toBeTrue();

            await client.lastRequest.answerAsync({ say: 'I wait more.' });
            const { table, conversation: number } = await second;
            expect(number).toBe(reply.conversation);
            expect(table.handles.cards.get(marine)).toBe(context.battlefieldMarine);
        });

        it('tells of cards that come and go, and of the chat', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['drop-in'], groundArena: ['wampa'], hasInitiative: true },
                player2: { hand: ['vanquish'] },
                player3: {},
            });
            const { context } = contextRef;
            const { client, conversation, question, lastMessages } = converse();
            void conversation.askAsync(question('What now?'));
            await client.lastRequest.answerAsync({ say: 'I wait.' });

            context.game.chat(context.player2.player.id, 'watch this');
            context.player1.clickCard(context.dropIn);
            context.player2.clickCard(context.vanquish);
            context.player2.clickCard(context.wampa);
            void conversation.askAsync(question('And now?'));
            const news = lastMessages().slice(-1)[0].content;
            expect(news).toContain('H1 Drop In has left your hand.');
            expect(news).toContain('Wampa is no longer in play.');
            expect(news.match(/U[23] P1 player1's Clone Trooper/g).length).toBe(2);
            expect(news).toMatch(/P1 player1 \(YOU\): [^\n]*hand 0 cards/);
            expect(news).toMatch(/NEW IN THE CHAT\n {2}player2: watch this/);
        });

        it('starts afresh for a new round, after an undo, when a question came to nothing, and when there is no room left', async function () {
            await setupTableAsync();
            const { game } = contextRef.context;
            const { client, conversation, question, lastMessages } = converse();
            const askAsync = async ({ answer = true } = {}) => {
                const reply = conversation.askAsync(question('What now?'));
                const isAfresh = lastMessages().length === 2;
                await (answer ? client.lastRequest.answerAsync({ say: 'I wait.' }) : client.lastRequest.failAsync(LlmFailure.Timeout));
                expect((await reply).conversation).toBe(conversation.number);
                return isAfresh;
            };

            expect(await askAsync()).toBeTrue();
            expect(await askAsync()).toBeFalse();

            game.roundNumber++;
            expect(await askAsync()).toBeTrue();
            expect(await askAsync()).toBeFalse();

            conversation.forget();
            expect(await askAsync()).toBeTrue();

            expect(await askAsync({ answer: false })).toBeFalse();
            expect(await askAsync()).toBeTrue();
            expect(await askAsync()).toBeFalse();

            client.contextTokens = 500;
            expect(await askAsync()).toBeTrue();
        });

        it('stops a plan for someone who waits for a reply, and asks for it again after that', async function () {
            await setupTableAsync();
            const { client, conversation, question, lastMessages } = converse();
            const plan = conversation.askAsync(question('A plan?'));
            const reply = conversation.askAsync(question('A reply?', { priority: LlmRequestPriority.ChatReply }));
            expect(client.requests[0].request.signal.aborted).toBeTrue();
            await letRunAsync();

            expect(client.requests.length).toBe(2);
            expect(lastMessages().length).toBe(2);
            expect(lastMessages()[1].content.endsWith('A reply?')).toBeTrue();
            await client.lastRequest.answerAsync({ say: 'Hello.' });
            expect((await reply).result.ok).toBeTrue();

            // it goes on from the reply, as if the first time had never been
            expect(client.requests.length).toBe(3);
            expect(lastMessages().length).toBe(4);
            expect(lastMessages()[3].content).toBe('A plan?');
            await client.lastRequest.answerAsync({ say: 'A plan.' });
            expect((await plan).result.ok).toBeTrue();
        });

        it('opens with the whole table again when it was stopped before it had read one', async function () {
            await setupTableAsync();
            const { client, conversation, question, lastMessages } = converse();
            const first = conversation.askAsync(question('What now?'));
            await client.lastRequest.answerAsync({ say: 'I wait.' });
            await first;

            // no room left: the plan starts afresh, and gives way to a reply
            client.contextTokens = 500;
            void conversation.askAsync(question('A plan?'));
            expect(lastMessages().length).toBe(2);
            client.contextTokens = 8192;
            void conversation.askAsync(question('A reply?', { priority: LlmRequestPriority.ChatReply }));
            await letRunAsync();
            expect(client.requests.length).toBe(3);
            expect(lastMessages().length).toBe(2);
            expect(lastMessages()[1].content).toContain('UNITS IN PLAY');
        });

        it('asks nothing for a question that was dropped, or has nothing to ask after all', async function () {
            await setupTableAsync();
            const { client, conversation, question, errors } = converse();
            void conversation.askAsync(question('What now?'));
            const controller = new AbortController();
            const dropped = conversation.askAsync(question('Never mind?', { signal: controller.signal }));
            const pointless = conversation.askAsync(question('', { compose: () => null }));
            controller.abort();
            expect(await dropped).toBeNull();
            await client.lastRequest.answerAsync({ say: 'I wait.' });
            expect(await pointless).toBeNull();
            expect(client.requests.length).toBe(1);

            // an error while asking is told, and doesn't stop the next
            const failing = conversation.askAsync(question('', {
                compose: () => {
                    throw new Error('oops');
                },
            }));
            expect(await failing).toBeNull();
            expect(errors.map(({ message }) => message)).toEqual(['oops']);
            void conversation.askAsync(question('Still there?'));
            expect(client.requests.length).toBe(2);
        });

        describe('about its plan', function () {
            const plan: IPlanAnswer = {
                read: 'Player 2 leads.',
                players: { P2: { why: 'Leads.', stance: PlanStance.Target }, P3: { why: 'Behind.', stance: PlanStance.Neutral } },
                protect: ['U1'], focus: ['U2'], play: ['H1'], hold: [],
            };
            const noChange: IPlanUpdateAnswer = { news: 'Nothing.', players: [], protect: null, focus: null, play: null, hold: null };
            const startDiplomat = () => {
                const { game, player1 } = contextRef.context;
                const client = new FakeLlmClient();
                const scheduler = new TestScheduler();
                const errors: Error[] = [];
                const said: string[] = [];
                const diplomat = new Diplomat(game, player1.player.id, getBotPersona(BotPersonaName.K2SO), client, scheduler, {
                    say: (text) => said.push(text),
                    onError: (error) => errors.push(error),
                }, { people: [contextRef.context.player2.player.id], random: seedrandom('conversation') });
                const moveOnAsync = async () => {
                    diplomat.onStateChanged();
                    await scheduler.advanceAsync(Diplomat.PlanDelayMs);
                };
                return { client, diplomat, errors, said, moveOnAsync, lastTask: () => client.lastRequest.request.messages.slice(-1)[0].content.split('\n').slice(-1)[0] };
            };

            it('makes a plan once, and then only changes what needs to', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { client, diplomat, errors, moveOnAsync, lastTask } = startDiplomat();
                await moveOnAsync();
                expect(lastTask()).toMatch(/^TASK: PLAN\./);
                await client.lastRequest.answerAsync(plan);
                const first = diplomat.stance;

                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.pykeSentinel);
                await moveOnAsync();
                expect(lastTask()).toMatch(/^TASK: UPDATE\./);
                await client.lastRequest.answerAsync(noChange);
                expect(diplomat.stance).toEqual({ ...first, read: 'Nothing.', actionNumber: context.game.actionNumber, proposal: null });

                context.player2.clickCard(context.vanquish);
                context.player2.clickCard(context.wampa);
                await moveOnAsync();
                await client.lastRequest.answerAsync({ ...noChange, news: 'My Wampa is gone.', protect: [], players: [{ player: 'P3', why: 'Still there.', stance: PlanStance.Ally }] });
                expect(diplomat.stance.protect.size).toBe(0);
                expect(diplomat.stance.focus).toEqual(first.focus);
                expect(diplomat.stance.play).toEqual(first.play);
                expect([...diplomat.stance.players.values()].map(({ stance }) => stance)).toEqual([PlanStance.Target, PlanStance.Ally]);
                expect(errors).toEqual([]);
            });

            it('makes the next round\'s plan while the others choose what to resource, and puts it right once the round begins', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { client, diplomat, moveOnAsync, lastTask } = startDiplomat();
                await moveOnAsync();
                await client.lastRequest.answerAsync(plan);

                context.moveToRegroupPhase();
                await moveOnAsync();
                expect(context.game.currentPhase).toBe('regroup');
                expect(client.requests.length).toBe(2);
                expect(client.lastRequest.request.messages.length).toBe(2);
                expect(lastTask()).toMatch(/^TASK: PLAN\./);
                expect(client.lastRequest.request.messages[1].content).toContain('Before the next action phase every exhausted card readies');
                await client.lastRequest.answerAsync(plan);

                // once, however long the others take
                context.player1.clickPrompt('Done');
                await moveOnAsync();
                expect(client.requests.length).toBe(2);
                context.player2.clickPrompt('Done');
                context.player3.clickPrompt('Done');
                expect(context.game.currentPhase).toBe('action');
                await moveOnAsync();
                expect(client.requests.length).toBe(3);
                expect(lastTask()).toMatch(/^TASK: UPDATE\./);
                expect(diplomat.stance).not.toBeNull();
            });

            it('answers a chat line before it goes on planning', async function () {
                await setupTableAsync();
                const { context } = contextRef;
                const { client, diplomat, said, moveOnAsync, lastTask } = startDiplomat();
                await moveOnAsync();
                diplomat.hear({ from: context.player2.player.id, to: diplomat.playerId, text: 'Nice droid.' });
                await letRunAsync();
                expect(lastTask()).toMatch(/^TASK: MESSAGE\./);
                await client.lastRequest.answerAsync({ understood: 'A compliment.', from: 'P2', to: 'P1', decision: 'talk', terms: [], reply: 'I know.' });
                await letRunAsync();
                expect(said).toEqual(['I know.']);

                expect(lastTask()).toMatch(/^TASK: PLAN\./);
                await client.lastRequest.answerAsync(plan);
                expect(diplomat.stance?.read).toBe(plan.read);
            });
        });
    });
});
