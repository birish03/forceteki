import { z } from 'zod';
import type { IHttpClient } from '../IHttpClient';
import type { IScheduledTask, IScheduler } from '../IScheduler';

// Track L (LLM bots, long-term-project-docs/twin-suns-fork/TRACK-L-LLM-BOTS.md): the one way the game node talks to a
// language model. It speaks the OpenAI-compatible chat completions API that Ollama, llama.cpp's llama-server, LM Studio
// and vLLM all serve, so the model can run on any of them, on the same machine or across a private network.

/** Who wrote a message in the conversation sent to the model */
export enum LlmRole {
    System = 'system',
    User = 'user',
    Assistant = 'assistant',
}

export interface ILlmMessage {
    role: LlmRole;
    content: string;
}

/**
 * How soon a request is sent, when several wait for the model (it answers one at a time). A person waiting for a reply
 * in the chat comes first, then a deal being weighed, then a bot refreshing its plan in the background.
 */
export enum LlmRequestPriority {
    ChatReply = 'chatReply',
    Deal = 'deal',
    Plan = 'plan',
}

/** The order requests are sent in, most urgent first */
export const requestPriorityOrder: readonly LlmRequestPriority[] = [LlmRequestPriority.ChatReply, LlmRequestPriority.Deal, LlmRequestPriority.Plan];

/** Why a request got no answer */
export enum LlmFailure {

    /** The model did not answer within the request's time */
    Timeout = 'timeout',

    /** The caller gave up on it (its signal aborted), while it waited or while the model worked */
    Cancelled = 'cancelled',

    /** The model's server could not be reached at all */
    Unreachable = 'unreachable',

    /** The server answered with an HTTP error */
    HttpError = 'httpError',

    /** The server answered, but not with JSON of the shape asked for */
    BadAnswer = 'badAnswer',
}

/** How much a model that can think before it answers does so */
export enum LlmReasoningEffort {

    /** Answers at once, without thinking */
    None = 'none',
    Low = 'low',
    Medium = 'medium',
    High = 'high',
}

/** Where the model is and how long to give it */
export interface ILlmClientConfig {

    /** The API's base URL, up to and including `/v1`, e.g. `http://localhost:11434/v1` (Ollama) */
    endpoint: string;

    /** The model's name as the server knows it, e.g. `qwen3:8b` */
    model: string;

    /** How long one request may take once sent, in milliseconds */
    timeoutMs: number;

    /** Sent as a bearer token, for a server that wants one (a local one usually doesn't) */
    apiKey?: string;

    /**
     * For a model that can think before it answers: how much it does, sent as `reasoning_effort`. Without it the server
     * decides, and Ollama lets such a model think. Leave it out for a model that can't think: a server may refuse it.
     */
    reasoningEffort?: LlmReasoningEffort;

    /** How many tokens the server lets the model read and write in one go (default {@link DEFAULT_LLM_CONTEXT_TOKENS}) */
    contextTokens?: number;
}

export const DEFAULT_LLM_TIMEOUT_MS = 20_000;

/** What the desktop's Ollama is set to. A server that gets more than it has room for drops the start without a word. */
export const DEFAULT_LLM_CONTEXT_TOKENS = 8192;

/** How long the health check waits for the server */
export const LLM_HEALTH_CHECK_TIMEOUT_MS = 3_000;

/** How often a game server checks that its model answers (Track L, L5: the model may be on a PC that comes and goes) */
export const LLM_HEALTH_CHECK_INTERVAL_MS = 10_000;

/**
 * The model's settings from the environment, or null when there is no model: `LLM_BOT_ENDPOINT` and `LLM_BOT_MODEL` are
 * both needed; `LLM_BOT_TIMEOUT_MS` (default {@link DEFAULT_LLM_TIMEOUT_MS}), `LLM_BOT_CONTEXT_TOKENS` (default
 * {@link DEFAULT_LLM_CONTEXT_TOKENS}), `LLM_BOT_API_KEY` and `LLM_BOT_REASONING_EFFORT` (a {@link LlmReasoningEffort}, left out if
 * it is not one) are optional.
 */
export function buildLlmClientConfigFromEnvironment(env: NodeJS.ProcessEnv = process.env): ILlmClientConfig | null {
    const endpoint = env.LLM_BOT_ENDPOINT?.trim();
    const model = env.LLM_BOT_MODEL?.trim();
    if (!endpoint || !model) {
        return null;
    }

    const timeoutMs = Number(env.LLM_BOT_TIMEOUT_MS);
    const contextTokens = Number(env.LLM_BOT_CONTEXT_TOKENS);
    return {
        endpoint: endpoint.replace(/\/+$/, ''),
        model,
        timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_LLM_TIMEOUT_MS,
        ...(Number.isFinite(contextTokens) && contextTokens > 0 && { contextTokens }),
        ...(env.LLM_BOT_API_KEY && { apiKey: env.LLM_BOT_API_KEY }),
        ...(isLlmReasoningEffort(env.LLM_BOT_REASONING_EFFORT) && { reasoningEffort: env.LLM_BOT_REASONING_EFFORT }),
    };
}

export function isLlmReasoningEffort(value: unknown): value is LlmReasoningEffort {
    return typeof value === 'string' && (Object.values(LlmReasoningEffort) as string[]).includes(value);
}

/** A request for an answer in JSON of a given shape */
export interface ILlmJsonRequest<T> {
    messages: ILlmMessage[];

    /** A name for the answer's shape (letters, digits, `_` and `-`), sent with its JSON schema */
    schemaName: string;

    /** The answer's shape: the server is asked to keep to its JSON schema, and the answer is checked against it */
    schema: z.ZodType<T>;
    priority: LlmRequestPriority;

    /** Most tokens the model may write */
    maxTokens?: number;
    temperature?: number;

    /** Aborting it drops the request, whether it is still waiting or already sent */
    signal?: AbortSignal;

    /** Overrides the configured {@link ILlmClientConfig.timeoutMs} */
    timeoutMs?: number;
}

/** How long a request took, in milliseconds of the client's scheduler */
export interface ILlmTiming {

    /** Waiting for the requests ahead of it */
    queuedMs: number;

    /** From sending it to the answer (or the failure) */
    latencyMs: number;
}

export interface ILlmTokenUsage {
    promptTokens: number;
    completionTokens: number;
}

/** `text` is the answer word for word as the model wrote it */
export type LlmResult<T> =
  | ({ ok: true; value: T; text: string; usage?: ILlmTokenUsage } & ILlmTiming)
  | ({ ok: false; failure: LlmFailure; detail: string } & ILlmTiming);

/** The model's side of an LLM bot. Never throws: every way a request can fail comes back as a {@link LlmFailure}. */
export interface ILlmClient {
    readonly model: string;

    /** How many tokens a request and its answer may take together */
    readonly contextTokens: number;

    /** Asks for an answer in JSON of the request's shape */
    completeJsonAsync<T>(request: ILlmJsonRequest<T>): Promise<LlmResult<T>>;

    /** Whether the server answers and serves models, within {@link LLM_HEALTH_CHECK_TIMEOUT_MS} */
    checkHealthAsync(): Promise<boolean>;

    /** Requests waiting for the model (not counting the one it is working on) */
    readonly queuedCount: number;
}

interface IQueuedRequest {
    priority: LlmRequestPriority;
    order: number;
    enqueuedAt: number;
    signal?: AbortSignal;
    onAbort?: () => void;
    start: (queuedMs: number) => void;
    cancel: (queuedMs: number) => void;
}

/** The part of a chat completions response the client reads */
const completionResponseSchema = z.object({
    choices: z.array(z.object({
        message: z.object({ content: z.string().nullable()
            .optional() }),
    })).min(1),
    usage: z.object({
        prompt_tokens: z.number(),
        completion_tokens: z.number(),
    }).optional(),
});

/** Longest detail kept from a failure (an HTTP error page, a bad answer) */
const MAX_DETAIL_LENGTH = 500;

/**
 * Talks to an OpenAI-compatible model server, one request at a time: a local model has one GPU, and a second request
 * sent at once would only slow both down. Waiting requests go most urgent first ({@link LlmRequestPriority}), then in
 * the order they came. Each answer is asked for as JSON of a given shape (`response_format` with a JSON schema, which
 * the server enforces as it generates) and checked against that shape again on arrival.
 *
 * Time comes from the scheduler, so a spec runs it on the virtual clock.
 */
export class LlmClient implements ILlmClient {
    private readonly config: ILlmClientConfig;
    private readonly httpClient: IHttpClient;
    private readonly scheduler: IScheduler;
    private readonly queue: IQueuedRequest[] = [];
    private busy = false;
    private nextOrder = 0;

    public constructor(config: ILlmClientConfig, httpClient: IHttpClient, scheduler: IScheduler) {
        this.config = config;
        this.httpClient = httpClient;
        this.scheduler = scheduler;
    }

    public get model(): string {
        return this.config.model;
    }

    public get contextTokens(): number {
        return this.config.contextTokens ?? DEFAULT_LLM_CONTEXT_TOKENS;
    }

    public get queuedCount(): number {
        return this.queue.length;
    }

    public completeJsonAsync<T>(request: ILlmJsonRequest<T>): Promise<LlmResult<T>> {
        if (request.signal?.aborted) {
            return Promise.resolve(failed(LlmFailure.Cancelled, 'cancelled before it was queued', 0, 0));
        }

        return new Promise<LlmResult<T>>((resolve) => {
            const entry: IQueuedRequest = {
                priority: request.priority,
                order: this.nextOrder++,
                enqueuedAt: this.scheduler.now(),
                signal: request.signal,
                start: (queuedMs) => {
                    this.sendAsync(request, queuedMs)
                        .then(resolve)
                        .finally(() => {
                            this.busy = false;
                            this.sendNext();
                        });
                },
                cancel: (queuedMs) => resolve(failed(LlmFailure.Cancelled, 'cancelled while waiting for the model', queuedMs, 0)),
            };

            if (request.signal) {
                entry.onAbort = () => {
                    const index = this.queue.indexOf(entry);
                    if (index >= 0) {
                        this.queue.splice(index, 1);
                        entry.cancel(this.scheduler.now() - entry.enqueuedAt);
                    }
                };
                request.signal.addEventListener('abort', entry.onAbort, { once: true });
            }

            this.queue.push(entry);
            this.sendNext();
        });
    }

    public async checkHealthAsync(): Promise<boolean> {
        const controller = new AbortController();
        const timeout = this.scheduler.setTimeout(() => controller.abort(), LLM_HEALTH_CHECK_TIMEOUT_MS);
        try {
            const response = await this.httpClient.fetch(`${this.config.endpoint}/models`, {
                method: 'GET',
                headers: this.headers(),
                signal: controller.signal,
            });
            return response.ok;
        } catch {
            return false;
        } finally {
            timeout.cancel();
        }
    }

    /** Sends the most urgent waiting request, if the model is free */
    private sendNext(): void {
        if (this.busy || this.queue.length === 0) {
            return;
        }

        this.queue.sort((a, b) => requestPriorityOrder.indexOf(a.priority) - requestPriorityOrder.indexOf(b.priority) || a.order - b.order);
        const entry = this.queue.shift();
        if (entry.onAbort) {
            entry.signal.removeEventListener('abort', entry.onAbort);
        }
        this.busy = true;
        entry.start(this.scheduler.now() - entry.enqueuedAt);
    }

    private async sendAsync<T>(request: ILlmJsonRequest<T>, queuedMs: number): Promise<LlmResult<T>> {
        const sentAt = this.scheduler.now();
        const elapsed = () => this.scheduler.now() - sentAt;

        if (request.signal?.aborted) {
            return failed(LlmFailure.Cancelled, 'cancelled while waiting for the model', queuedMs, 0);
        }

        const controller = new AbortController();
        let timedOut = false;
        const timeout: IScheduledTask = this.scheduler.setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, request.timeoutMs ?? this.config.timeoutMs);
        const cancel = () => controller.abort();
        request.signal?.addEventListener('abort', cancel, { once: true });

        try {
            let response: Response;
            try {
                response = await this.httpClient.fetch(`${this.config.endpoint}/chat/completions`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.headers() },
                    body: JSON.stringify(this.requestBody(request)),
                    signal: controller.signal,
                });
            } catch (error) {
                if (timedOut) {
                    return failed(LlmFailure.Timeout, `no answer within ${request.timeoutMs ?? this.config.timeoutMs} ms`, queuedMs, elapsed());
                }
                if (request.signal?.aborted) {
                    return failed(LlmFailure.Cancelled, 'cancelled while the model worked', queuedMs, elapsed());
                }
                return failed(LlmFailure.Unreachable, errorText(error), queuedMs, elapsed());
            }

            let body: string;
            try {
                body = await response.text();
            } catch (error) {
                if (timedOut) {
                    return failed(LlmFailure.Timeout, `no answer within ${request.timeoutMs ?? this.config.timeoutMs} ms`, queuedMs, elapsed());
                }
                if (request.signal?.aborted) {
                    return failed(LlmFailure.Cancelled, 'cancelled while the model worked', queuedMs, elapsed());
                }
                return failed(LlmFailure.Unreachable, errorText(error), queuedMs, elapsed());
            }

            if (!response.ok) {
                return failed(LlmFailure.HttpError, `HTTP ${response.status}: ${truncate(body)}`, queuedMs, elapsed());
            }

            return this.readAnswer(body, request.schema, queuedMs, elapsed());
        } finally {
            timeout.cancel();
            request.signal?.removeEventListener('abort', cancel);
        }
    }

    private requestBody<T>(request: ILlmJsonRequest<T>): Record<string, unknown> {
        return {
            model: this.config.model,
            messages: request.messages,
            stream: false,
            ...(request.maxTokens != null && { max_tokens: request.maxTokens }),
            ...(request.temperature != null && { temperature: request.temperature }),
            ...(this.config.reasoningEffort && { reasoning_effort: this.config.reasoningEffort }),
            response_format: {
                type: 'json_schema',
                json_schema: {
                    name: request.schemaName,
                    strict: true,
                    schema: answerJsonSchema(request.schema),
                },
            },
        };
    }

    private readAnswer<T>(body: string, schema: z.ZodType<T>, queuedMs: number, latencyMs: number): LlmResult<T> {
        let completion: z.infer<typeof completionResponseSchema>;
        try {
            const parsed = completionResponseSchema.safeParse(JSON.parse(body));
            if (!parsed.success) {
                return failed(LlmFailure.BadAnswer, `not a chat completion: ${truncate(body)}`, queuedMs, latencyMs);
            }
            completion = parsed.data;
        } catch {
            return failed(LlmFailure.BadAnswer, `not JSON: ${truncate(body)}`, queuedMs, latencyMs);
        }

        const content = completion.choices[0].message.content ?? '';
        let json: unknown;
        try {
            json = JSON.parse(answerJsonText(content));
        } catch {
            return failed(LlmFailure.BadAnswer, `the answer is not JSON: ${truncate(content)}`, queuedMs, latencyMs);
        }

        const answer = schema.safeParse(json);
        if (!answer.success) {
            const issues = answer.error.issues.map((issue) => `${issue.path.join('.') || '(answer)'}: ${issue.message}`).join('; ');
            return failed(LlmFailure.BadAnswer, `the answer is not of the shape asked for: ${truncate(issues)}`, queuedMs, latencyMs);
        }

        return {
            ok: true,
            value: answer.data,
            text: content,
            queuedMs,
            latencyMs,
            ...(completion.usage && {
                usage: { promptTokens: completion.usage.prompt_tokens, completionTokens: completion.usage.completion_tokens },
            }),
        };
    }

    private headers(): Record<string, string> {
        return this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {};
    }
}

/**
 * The JSON in a model's answer. A server that enforces the schema sends it bare, but some models wrap it in a Markdown
 * code fence or write their reasoning first, in `<think>` tags, even when asked not to.
 */
export function answerJsonText(content: string): string {
    let text = content.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    const fenced = (/^```(?:json)?\s*([\s\S]*?)\s*```$/).exec(text);
    if (fenced) {
        text = fenced[1];
    }
    return text;
}

/** An answer shape's JSON schema as sent to the server: without the `$schema` dialect line, which some servers reject */
export function answerJsonSchema(schema: z.ZodType): Record<string, unknown> {
    const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
    return jsonSchema;
}

function failed<T>(failure: LlmFailure, detail: string, queuedMs: number, latencyMs: number): LlmResult<T> {
    return { ok: false, failure, detail, queuedMs, latencyMs };
}

function errorText(error: unknown): string {
    if (error instanceof Error) {
        const cause = (error as Error & { cause?: unknown }).cause;
        return cause instanceof Error ? `${error.message} (${cause.message})` : error.message;
    }
    return String(error);
}

function truncate(text: string): string {
    return text.length > MAX_DETAIL_LENGTH ? `${text.slice(0, MAX_DETAIL_LENGTH)}…` : text;
}
