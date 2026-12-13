import type { z } from 'zod';
import type { ILlmClient, ILlmMessage, LlmResult } from '../../../utils/llm/LlmClient';
import { LlmFailure, LlmRequestPriority, LlmRole, requestPriorityOrder } from '../../../utils/llm/LlmClient';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { BotBoardView, roundAtHand } from '../BotBoardView';
import type { ITableNotes, PromptKind } from './Prompts';
import { describeNotes } from './Prompts';
import type { ITableDescription } from './TableDescriber';
import { describeChanges, describeTable, HandleBook } from './TableDescriber';

// Track L, L4b: one LLM bot's running conversation with its model.

/** The table a question is asked about */
export interface IAskedTable {
    view: BotBoardView;
    table: ITableDescription;

    /** Which conversation this is: one more each time it starts afresh, when the model has nothing before it to go by */
    conversation: number;
}

/** A question in words */
export interface IPrompt<T> {
    kind: PromptKind;
    task: string;

    /** The answer's shape */
    schema: z.ZodType<T>;

    /** Most tokens the answer may take: the conversation keeps that much room for it */
    maxTokens: number;
}

export interface IQuestion<T> {

    /** What is asked about the table as it is when the model gets to it. Null to ask nothing after all. */
    compose(asked: IAskedTable): IPrompt<T> | null;
    priority: LlmRequestPriority;
    temperature: number;

    /** Aborting it drops the question, whether it is still waiting or already asked */
    signal?: AbortSignal;
}

/** An answer, with the table it is about */
export interface IReply<T> extends IAskedTable {
    result: LlmResult<T>;
}

export interface ITableConversationContext {
    game: Game;
    playerId: string;
    client: ILlmClient;

    /** What the model is told before anything else */
    systemPrompt: () => string;
    notes: (view: BotBoardView, table: ITableDescription) => ITableNotes;

    /** Called with anything asking threw: the model failing to answer is no error, but a reply */
    onError(error: Error): void;
}

interface IWaitingQuestion {
    question: IQuestion<unknown>;
    order: number;
    settle: (reply: IReply<unknown> | null) => void;
}

/** What the model has read of the table so far */
interface IKnownTable {
    table: ITableDescription;
    notes: ITableNotes;
    round: number;
    actionNumber: number;
}

/** A token is about 3.8 characters of a table in English; a little less, to be safe */
const CHARACTERS_PER_TOKEN = 3.3;

/**
 * What one bot has said to its model and heard from it since the start of the round. It opens with the whole table, and
 * each question after that tells only what has changed since the one before: the model's server keeps what it has read
 * of a conversation that goes on, so it has only the news to read. It starts afresh, from the whole table:
 * - for each round: a small model that hears only of changes loses track in the end;
 * - after an undo, or a question that came to nothing;
 * - when the model has no room left for more.
 *
 * Questions go one at a time, the most urgent first, and each is put in words only when its turn comes, so that it is
 * about the table as it is then. Someone waiting for a reply doesn't wait for a plan: the model stops, and is asked for the
 * plan again after it. That costs little, as it keeps what it has read.
 */
export class TableConversation {
    private readonly context: ITableConversationContext;
    private readonly waiting: IWaitingQuestion[] = [];
    private messages: ILlmMessage[] = [];
    private known: IKnownTable | null = null;
    private book = new HandleBook();

    /** What the conversation takes of the model's context so far */
    private tokens = 0;
    private started = 0;
    private nextOrder = 0;

    /** How many times it has been told to {@link forget}, also while the model was answering */
    private forgotten = 0;
    private isDisposed = false;

    /** The question the model is answering, and what stops it to let a more urgent one through */
    private asking: { entry: IWaitingQuestion; giveWay: AbortController } | null = null;

    public constructor(context: ITableConversationContext) {
        this.context = context;
    }

    /** The current conversation's number ({@link IAskedTable.conversation}): 0 before the first */
    public get number(): number {
        return this.started;
    }

    /** Asks a question. The reply is null when it was dropped before the model was asked. */
    public askAsync<T>(question: IQuestion<T>): Promise<IReply<T> | null> {
        return new Promise((resolve) => {
            const entry: IWaitingQuestion = { question, order: this.nextOrder++, settle: resolve as IWaitingQuestion['settle'] };
            this.waiting.push(entry);
            question.signal?.addEventListener('abort', () => this.drop(entry), { once: true });
            if (question.priority === LlmRequestPriority.ChatReply && this.asking?.entry.question.priority === LlmRequestPriority.Plan) {
                this.asking.giveWay.abort();
            }
            this.askNext();
        });
    }

    /** Starts afresh with the next question: what the model has been told never was */
    public forget(): void {
        this.forgotten++;
        this.messages = [];
        this.known = null;
    }

    public dispose(): void {
        this.isDisposed = true;
        this.asking?.giveWay.abort();
        this.waiting.splice(0).forEach(({ settle }) => settle(null));
    }

    private get game(): Game {
        return this.context.game;
    }

    private get player(): Player {
        return this.game.getPlayerById(this.context.playerId);
    }

    private drop(entry: IWaitingQuestion): void {
        const index = this.waiting.indexOf(entry);
        if (index >= 0) {
            this.waiting.splice(index, 1);
            entry.settle(null);
        }
        if (this.asking?.entry === entry) {
            this.asking.giveWay.abort();
        }
    }

    private askNext(): void {
        if (this.asking || this.isDisposed || this.waiting.length === 0) {
            return;
        }
        const urgency = ({ question }: IWaitingQuestion) => requestPriorityOrder.indexOf(question.priority);
        this.waiting.sort((a, b) => urgency(a) - urgency(b) || a.order - b.order);
        const entry = this.waiting.shift();
        const { question } = entry;
        const giveWay = new AbortController();
        this.asking = { entry, giveWay };
        this.sendAsync(question, giveWay.signal)
            .catch((error) => {
                this.forget();
                this.context.onError(error);
                return null;
            })
            .then((reply) => {
                this.asking = null;
                if (giveWay.signal.aborted && reply?.result.ok !== true && !question.signal?.aborted && !this.isDisposed) {
                    this.waiting.push(entry);
                } else {
                    entry.settle(reply);
                }
                this.askNext();
            });
    }

    private async sendAsync<T>(question: IQuestion<T>, signal: AbortSignal): Promise<IReply<T> | null> {
        const goesOn = this.known !== null && this.known.round === roundAtHand(this.game) && this.known.actionNumber <= this.game.actionNumber;
        const asked = (goesOn && this.compose(question)) || this.compose(question, { afresh: true });
        if (!asked) {
            return null;
        }

        const { view, table, notes, text, prompt } = asked;
        const said: ILlmMessage = { role: LlmRole.User, content: text };
        const messages = [...this.messages, said];
        const known: IKnownTable = { table, notes, round: roundAtHand(this.game), actionNumber: this.game.actionNumber };
        const { started: conversation, forgotten } = this;
        const result = await this.context.client.completeJsonAsync({
            messages,
            schemaName: prompt.kind,
            schema: prompt.schema,
            priority: question.priority,
            maxTokens: prompt.maxTokens,
            temperature: question.temperature,
            signal,
        });

        if (result.ok === true && this.forgotten === forgotten) {
            // word for word as the model wrote it: its server knows its own words again
            this.messages = [...messages, { role: LlmRole.Assistant, content: result.text }];
            this.known = known;
            this.tokens = result.usage ? result.usage.promptTokens + result.usage.completionTokens : tokensOf(this.messages);
        } else if (result.ok === true || result.failure !== LlmFailure.Cancelled) {
            // one that was stopped was never asked: the conversation goes on from before it
            this.forget();
        }
        return { result, view, table, conversation };
    }

    /**
     * Puts a question in words, after what has changed since the last or, `afresh`, after the whole table. Null when there
     * is nothing to ask after all, or no room for it in this conversation.
     */
    private compose<T>(question: IQuestion<T>, { afresh = false } = {}) {
        const book = afresh ? new HandleBook() : this.book;
        const view = new BotBoardView(this.game, this.player);
        const table = describeTable(view, { handles: book });
        const notes = this.context.notes(view, table);
        const conversation = afresh ? this.started + 1 : this.started;
        const prompt = question.compose({ view, table, conversation });
        if (!prompt) {
            return null;
        }

        const news = afresh ? [table.text, describeNotes(notes)] : [describeChanges(this.known.table, table), describeNotes(notes, this.known.notes)];
        const text = [...news, prompt.task].filter((part) => part.length > 0).join('\n\n');
        if (afresh) {
            // until the model has answered, it has read nothing of this conversation
            this.known = null;
            this.book = book;
            this.started = conversation;
            this.messages = [{ role: LlmRole.System, content: this.context.systemPrompt() }];
        } else if (this.tokens + text.length / CHARACTERS_PER_TOKEN + prompt.maxTokens > this.context.client.contextTokens) {
            return null;
        }
        return { view, table, notes, text, prompt };
    }
}

function tokensOf(messages: readonly ILlmMessage[]): number {
    return messages.reduce((total, { content }) => total + content.length, 0) / CHARACTERS_PER_TOKEN;
}
