import { z } from 'zod';

import type { ILlmClientConfig, ILlmJsonRequest, LlmResult } from '../../../../server/utils/llm/LlmClient';
import {
    buildLlmClientConfigFromEnvironment,
    DEFAULT_LLM_TIMEOUT_MS,
    LLM_HEALTH_CHECK_TIMEOUT_MS,
    LlmClient,
    LlmFailure,
    LlmReasoningEffort,
    LlmRequestPriority,
    LlmRole,
} from '../../../../server/utils/llm/LlmClient';
import type { IFakeHttpResponse } from '../../../helpers/server/FakeHttpClient';
import { FakeHttpClient } from '../../../helpers/server/FakeHttpClient';
import { TestScheduler } from '../../../helpers/server/TestScheduler';

const config: ILlmClientConfig = { endpoint: 'http://gpu-box:11434/v1', model: 'test-model', timeoutMs: 10_000 };

const replySchema = z.object({
    reply: z.string(),
    accept: z.boolean(),
});

/** A chat completion whose message is `content`, as the server sends it */
function completion(content: string, usage?: { prompt_tokens: number; completion_tokens: number }): IFakeHttpResponse {
    return { body: { choices: [{ message: { role: 'assistant', content } }], ...(usage && { usage }) } };
}

function request(text: string, priority = LlmRequestPriority.Plan, signal?: AbortSignal): ILlmJsonRequest<z.infer<typeof replySchema>> {
    return {
        messages: [{ role: LlmRole.System, content: 'You are a droid.' }, { role: LlmRole.User, content: text }],
        schemaName: 'reply',
        schema: replySchema,
        priority,
        ...(signal && { signal }),
    };
}

/** The last message of each request the model was sent, in the order they were sent */
function sentTexts(httpClient: FakeHttpClient): string[] {
    return httpClient.requestsTo('/chat/completions').map((sent) => {
        const messages = JSON.parse(sent.body).messages as { content: string }[];
        return messages[messages.length - 1].content;
    });
}

describe('LlmClient', function () {
    let httpClient: FakeHttpClient;
    let scheduler: TestScheduler;
    let client: LlmClient;

    beforeEach(function () {
        httpClient = new FakeHttpClient();
        scheduler = new TestScheduler();
        client = new LlmClient(config, httpClient, scheduler);
    });

    describe('settings from the environment', function () {
        it('are absent without both an endpoint and a model', function () {
            expect(buildLlmClientConfigFromEnvironment({})).toBeNull();
            expect(buildLlmClientConfigFromEnvironment({ LLM_BOT_ENDPOINT: 'http://localhost:11434/v1' })).toBeNull();
            expect(buildLlmClientConfigFromEnvironment({ LLM_BOT_MODEL: 'qwen3:8b' })).toBeNull();
        });

        it('take the endpoint without a trailing slash, the model, a timeout and a key', function () {
            expect(buildLlmClientConfigFromEnvironment({
                LLM_BOT_ENDPOINT: 'http://localhost:11434/v1/',
                LLM_BOT_MODEL: 'qwen3:8b',
                LLM_BOT_TIMEOUT_MS: '15000',
                LLM_BOT_API_KEY: 'secret',
            })).toEqual({ endpoint: 'http://localhost:11434/v1', model: 'qwen3:8b', timeoutMs: 15000, apiKey: 'secret' });
        });

        it('fall back to the default timeout when it is missing or not a positive number', function () {
            const base = { LLM_BOT_ENDPOINT: 'http://localhost:11434/v1', LLM_BOT_MODEL: 'qwen3:8b' };
            expect(buildLlmClientConfigFromEnvironment(base).timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
            expect(buildLlmClientConfigFromEnvironment({ ...base, LLM_BOT_TIMEOUT_MS: 'soon' }).timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
            expect(buildLlmClientConfigFromEnvironment({ ...base, LLM_BOT_TIMEOUT_MS: '-5' }).timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
        });
    });

    describe('how much the model thinks', function () {
        it('is left to the server unless it is set', async function () {
            await client.completeJsonAsync(request('Deal?'));
            const quick = new LlmClient({ ...config, reasoningEffort: LlmReasoningEffort.None }, httpClient, scheduler);
            await quick.completeJsonAsync(request('Deal?'));

            const [byDefault, withoutThinking] = httpClient.requestsTo('/chat/completions').map((sent) => JSON.parse(sent.body));
            expect('reasoning_effort' in byDefault).toBeFalse();
            expect(withoutThinking.reasoning_effort).toBe('none');
        });

        it('comes from the environment, where anything else than an effort is left out', function () {
            const base = { LLM_BOT_ENDPOINT: 'http://localhost:11434/v1', LLM_BOT_MODEL: 'qwen3:8b' };
            expect(buildLlmClientConfigFromEnvironment({ ...base, LLM_BOT_REASONING_EFFORT: 'none' }).reasoningEffort).toBe(LlmReasoningEffort.None);
            expect('reasoningEffort' in buildLlmClientConfigFromEnvironment({ ...base, LLM_BOT_REASONING_EFFORT: 'off' })).toBeFalse();
            expect('reasoningEffort' in buildLlmClientConfigFromEnvironment(base)).toBeFalse();
        });
    });

    describe('an answer', function () {
        it('is asked for as JSON of the given shape, in the OpenAI-compatible format', async function () {
            httpClient.setResponse('/chat/completions', completion('{"reply":"Deal.","accept":true}'));

            await client.completeJsonAsync({ ...request('Deal?'), maxTokens: 200, temperature: 0.4 });

            const [sent] = httpClient.requestsTo('/chat/completions');
            expect(sent.url).toBe('http://gpu-box:11434/v1/chat/completions');
            expect(sent.method).toBe('POST');
            const body = JSON.parse(sent.body);
            expect(body.model).toBe('test-model');
            expect(body.stream).toBeFalse();
            expect(body.max_tokens).toBe(200);
            expect(body.temperature).toBe(0.4);
            expect(body.messages).toEqual([
                { role: 'system', content: 'You are a droid.' },
                { role: 'user', content: 'Deal?' },
            ]);
            expect(body.response_format.type).toBe('json_schema');
            expect(body.response_format.json_schema.name).toBe('reply');
            expect(body.response_format.json_schema.schema.$schema).toBeUndefined();
            expect(body.response_format.json_schema.schema.properties.reply).toEqual({ type: 'string' });
            expect(body.response_format.json_schema.schema.required).toEqual(['reply', 'accept']);
        });

        it('sends the key as a bearer token only when there is one', async function () {
            await client.completeJsonAsync(request('Deal?'));
            const keyed = new LlmClient({ ...config, apiKey: 'secret' }, httpClient, scheduler);
            await keyed.completeJsonAsync(request('Deal?'));

            const [withoutKey, withKey] = httpClient.requestsTo('/chat/completions');
            expect(withoutKey.headers.Authorization).toBeUndefined();
            expect(withKey.headers.Authorization).toBe('Bearer secret');
        });

        it('comes back checked, with its token usage', async function () {
            httpClient.setResponse('/chat/completions', completion('{"reply":"Deal.","accept":true}', { prompt_tokens: 812, completion_tokens: 14 }));

            const result = await client.completeJsonAsync(request('Deal?'));

            expect(result).toEqual(jasmine.objectContaining({
                ok: true,
                value: { reply: 'Deal.', accept: true },
                usage: { promptTokens: 812, completionTokens: 14 },
            }));
        });

        it('is read through a Markdown fence and past the model thinking aloud', async function () {
            httpClient.setResponse('/chat/completions', completion('<think>They offer a heal.</think>\n```json\n{"reply":"Fine.","accept":true}\n```'));

            const result = await client.completeJsonAsync(request('Deal?'));

            expect(result).toEqual(jasmine.objectContaining({ ok: true, value: { reply: 'Fine.', accept: true } }));
        });

        it('is a bad answer when it is not JSON, or not of the shape asked for', async function () {
            httpClient.setResponse('/chat/completions',
                completion('Sure, deal!'),
                completion('{"reply":"Deal."}'),
                { body: { error: 'no choices' } });

            const notJson = await client.completeJsonAsync(request('one'));
            const wrongShape = await client.completeJsonAsync(request('two'));
            const notACompletion = await client.completeJsonAsync(request('three'));

            expect(notJson).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.BadAnswer }));
            expect(wrongShape).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.BadAnswer, detail: jasmine.stringContaining('accept') }));
            expect(notACompletion).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.BadAnswer }));
        });

        it('fails as an HTTP error or an unreachable server, without throwing', async function () {
            httpClient.setResponse('/chat/completions', { status: 500, rawBody: 'model not loaded' }, { networkError: true });

            const httpError = await client.completeJsonAsync(request('one'));
            const unreachable = await client.completeJsonAsync(request('two'));

            expect(httpError).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.HttpError, detail: 'HTTP 500: model not loaded' }));
            expect(unreachable).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Unreachable }));
        });

        it('times out at the configured time, to the millisecond, and says how long it took', async function () {
            httpClient.setResponse('/chat/completions', { hang: true });
            let result: LlmResult<z.infer<typeof replySchema>> | undefined;
            void client.completeJsonAsync(request('Deal?')).then((answer) => (result = answer));

            await scheduler.advanceToDeadlineAsync(config.timeoutMs, {
                justBefore: () => expect(result).toBeUndefined(),
                atDeadline: () => expect(result).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Timeout, latencyMs: config.timeoutMs })),
            });
        });

        it('takes a timeout of its own over the configured one', async function () {
            httpClient.setResponse('/chat/completions', { hang: true });
            let result: LlmResult<z.infer<typeof replySchema>> | undefined;
            void client.completeJsonAsync({ ...request('Deal?'), timeoutMs: 2_000 }).then((answer) => (result = answer));

            await scheduler.advanceAsync(2_000);

            expect(result).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Timeout }));
        });
    });

    describe('waiting for the model', function () {
        it('sends one request at a time, the most urgent waiting first, then in the order they came', async function () {
            // the first plan holds the model until it times out; the others wait meanwhile
            httpClient.setResponse('/chat/completions', { hang: true }, completion('{"reply":"ok","accept":true}'));
            const results: Promise<unknown>[] = [
                client.completeJsonAsync(request('plan 1', LlmRequestPriority.Plan)),
                client.completeJsonAsync(request('plan 2', LlmRequestPriority.Plan)),
                client.completeJsonAsync(request('deal', LlmRequestPriority.Deal)),
                client.completeJsonAsync(request('chat 1', LlmRequestPriority.ChatReply)),
                client.completeJsonAsync(request('chat 2', LlmRequestPriority.ChatReply)),
            ];

            expect(sentTexts(httpClient)).toEqual(['plan 1']);
            expect(client.queuedCount).toBe(4);

            await scheduler.advanceAsync(config.timeoutMs);
            await Promise.all(results);

            expect(sentTexts(httpClient)).toEqual(['plan 1', 'chat 1', 'chat 2', 'deal', 'plan 2']);
            expect(client.queuedCount).toBe(0);
        });

        it('counts the time a request waited apart from the time the model took', async function () {
            httpClient.setResponse('/chat/completions', { hang: true }, completion('{"reply":"ok","accept":true}'));
            void client.completeJsonAsync(request('first'));
            const second = client.completeJsonAsync(request('second'));

            await scheduler.advanceAsync(config.timeoutMs);

            expect(await second).toEqual(jasmine.objectContaining({ ok: true, queuedMs: config.timeoutMs, latencyMs: 0 }));
        });

        it('drops a request cancelled while it waits, without sending it', async function () {
            httpClient.setResponse('/chat/completions', { hang: true }, completion('{"reply":"ok","accept":true}'));
            const controller = new AbortController();
            void client.completeJsonAsync(request('first'));
            const cancelled = client.completeJsonAsync(request('cancelled', LlmRequestPriority.Plan, controller.signal));
            const after = client.completeJsonAsync(request('after'));

            controller.abort();
            expect(await cancelled).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Cancelled }));
            expect(client.queuedCount).toBe(1);

            await scheduler.advanceAsync(config.timeoutMs);
            await after;
            expect(sentTexts(httpClient)).toEqual(['first', 'after']);
        });

        it('gives up a request cancelled while the model works on it, and moves on to the next', async function () {
            httpClient.setResponse('/chat/completions', { hang: true }, completion('{"reply":"ok","accept":true}'));
            const controller = new AbortController();
            const cancelled = client.completeJsonAsync(request('cancelled', LlmRequestPriority.Plan, controller.signal));
            const next = client.completeJsonAsync(request('next'));

            controller.abort();

            expect(await cancelled).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Cancelled }));
            expect(await next).toEqual(jasmine.objectContaining({ ok: true }));
            expect(sentTexts(httpClient)).toEqual(['cancelled', 'next']);
        });

        it('never sends a request cancelled before it was made', async function () {
            const controller = new AbortController();
            controller.abort();

            const result = await client.completeJsonAsync(request('too late', LlmRequestPriority.Plan, controller.signal));

            expect(result).toEqual(jasmine.objectContaining({ ok: false, failure: LlmFailure.Cancelled }));
            expect(httpClient.requests.length).toBe(0);
        });
    });

    describe('the health check', function () {
        it('asks the server for its models', async function () {
            httpClient.setResponse('/models', { body: { data: [{ id: 'test-model' }] } });

            expect(await client.checkHealthAsync()).toBeTrue();
            expect(httpClient.requests.map((sent) => sent.url)).toEqual(['http://gpu-box:11434/v1/models']);
        });

        it('fails when the server is down, answers with an error, or takes too long', async function () {
            httpClient.setResponse('/models', { networkError: true }, { status: 503 }, { hang: true });

            expect(await client.checkHealthAsync()).toBeFalse();
            expect(await client.checkHealthAsync()).toBeFalse();

            let healthy: boolean | undefined;
            void client.checkHealthAsync().then((answer) => (healthy = answer));
            await scheduler.advanceToDeadlineAsync(LLM_HEALTH_CHECK_TIMEOUT_MS, {
                justBefore: () => expect(healthy).toBeUndefined(),
                atDeadline: () => expect(healthy).toBeFalse(),
            });
        });
    });
});
