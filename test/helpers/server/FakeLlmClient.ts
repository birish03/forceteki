import type { ILlmClient, ILlmJsonRequest, LlmResult } from '../../../server/utils/llm/LlmClient';
import { DEFAULT_LLM_CONTEXT_TOKENS, LlmFailure } from '../../../server/utils/llm/LlmClient';

/** A request a spec's code made of the model, to answer when the spec likes */
export interface IFakeLlmRequest {
    request: ILlmJsonRequest<unknown>;

    /** Answers with `value`, which must have the shape asked for, and lets whoever waits for it run */
    answerAsync(value: unknown): Promise<void>;
    failAsync(failure?: LlmFailure): Promise<void>;
}

const letRun = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A language model whose answers the spec writes, one request at a time: nothing is answered until the spec does */
export class FakeLlmClient implements ILlmClient {
    public readonly model = 'fake';
    public readonly queuedCount = 0;
    public contextTokens = DEFAULT_LLM_CONTEXT_TOKENS;
    public healthy = true;

    /** Every request made, oldest first, the cancelled ones included */
    public readonly requests: IFakeLlmRequest[] = [];

    public get lastRequest(): IFakeLlmRequest {
        return this.requests[this.requests.length - 1];
    }

    public completeJsonAsync<T>(request: ILlmJsonRequest<T>): Promise<LlmResult<T>> {
        return new Promise((resolve) => {
            const fail = (failure: LlmFailure) => resolve({ ok: false, failure, detail: 'as the spec asked', queuedMs: 0, latencyMs: 0 });
            request.signal?.addEventListener('abort', () => fail(LlmFailure.Cancelled));
            this.requests.push({
                request,
                answerAsync: (value) => {
                    resolve({ ok: true, value: request.schema.parse(value), text: JSON.stringify(value), queuedMs: 0, latencyMs: 0 });
                    return letRun();
                },
                failAsync: (failure = LlmFailure.Timeout) => {
                    fail(failure);
                    return letRun();
                },
            });
        });
    }

    public checkHealthAsync(): Promise<boolean> {
        return Promise.resolve(this.healthy);
    }
}
