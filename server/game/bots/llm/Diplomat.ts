import type { IScheduledTask, IScheduler } from '../../../utils/IScheduler';
import type { ILlmClient, LlmFailure } from '../../../utils/llm/LlmClient';
import { LlmRequestPriority } from '../../../utils/llm/LlmClient';
import { PhaseName } from '../../core/Constants';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import type { RandomSource } from '../BotChoices';
import { DeedLog } from '../Deeds';
import type { IStanceSource } from '../strategies/DiplomatStrategy';
import { DealKeeper } from './DealKeeper';
import { DealLedger } from './DealLedger';
import { grudgeWeights } from './Grudges';
import type { IBotPersona } from './Personas';
import type { IPlanAnswer, IPlanUpdateAnswer } from './Prompts';
import { buildPlanAnswerSchema, buildPlanUpdateSchema, planTask, PromptKind, readAnswerHandles, systemPromptFor } from './Prompts';
import type { IStance } from './Stance';
import { buildStance, updateStance } from './Stance';
import { TableConversation } from './TableConversation';
import type { IHeardLine } from './TableTalk';
import { TableTalk } from './TableTalk';

export interface IDiplomatHandlers {

    /** Called when the bot starts asking for a plan, gets one, or fails to, and when its deals change */
    onChanged?(): void;

    /**
     * Sends a line to the table's chat as the bot (L4): `to` is the player it talks to, by id, or null for the whole table.
     * Without it, the bot keeps silent.
     */
    say?(text: string, to: string | null): void;

    /** Called when the bot starts or stops writing a line */
    onTypingChanged?(isTyping: boolean): void;

    /** Called with anything planning threw: the model failing to answer is no error, and is kept as {@link Diplomat.lastFailure} */
    onError(error: Error): void;
}

export interface IDiplomatOptions {

    /** Logged with an error, such as the lobby's id */
    errorMetadata?: Record<string, unknown>;

    /** The game's deeds, shared by the Diplomats at its table (default: a log of its own) */
    deeds?: DeedLog;

    /** The players the bot talks to and makes deals with, by id: the people at the table (default: nobody) */
    people?: readonly string[];

    /** For what its temper decides (default `Math.random`) */
    random?: RandomSource;
}

/** Why the model gave no plan, and what it said */
export interface IPlanFailure {
    failure: LlmFailure;
    detail: string;
}

/** A plan takes about 270 tokens, and 150 more with a deal to offer: an answer this long has gone astray */
const MAX_PLAN_TOKENS = 1000;

/** What has changed in it takes about 190 */
const MAX_UPDATE_TOKENS = 600;

/** As in the model bake-off: low, for plans that don't change their mind about the same table */
const PLAN_TEMPERATURE = 0.4;

/**
 * Track L: the model's side of one LLM bot. It has one conversation with its model ({@link TableConversation}): a plan for
 * each round, put right as the table changes, in the background, and the lines it says in the chat. It keeps the last plan
 * ({@link stance}) for the bot's strategy to play by. No move ever waits for it:
 * when the model is slow or away, the bot plays by an older plan or, after a while, by none. It also talks at the table
 * ({@link TableTalk}), and keeps what that leads to: the bot's deals ({@link dealKeeper}) and its grudges.
 *
 * It reads the game only between moves, never inside a simulation, and shows the model only what {@link BotBoardView}
 * lets the bot see.
 */
export class Diplomat implements IStanceSource {
    /** How long it waits after a change before it asks, so that a few changes at once are one question */
    public static readonly PlanDelayMs = 300;

    public readonly playerId: string;
    public readonly persona: IBotPersona;

    private readonly game: Game;
    private readonly conversation: TableConversation;
    private readonly scheduler: IScheduler;
    private readonly handlers: IDiplomatHandlers;
    private readonly errorMetadata: Record<string, unknown>;

    private readonly deeds: DeedLog;

    /** Made here, for this bot alone: it goes when the bot does */
    private readonly ownDeeds: DeedLog | null;
    private readonly ledger: DealLedger;
    public readonly dealKeeper: DealKeeper;
    public readonly talk: TableTalk;

    private lastStance: IStance | null = null;
    private _lastFailure: IPlanFailure | null = null;
    private _failuresInARow = 0;
    private task?: IScheduledTask;

    /** The question the model is answering, or that waits for it */
    private request?: { controller: AbortController; actionNumber: number };

    /** The conversation the last plan was made in: the model only knows its plan, and can change it, in that one */
    private plannedIn = -1;

    /** The table it last asked about: it asks once for each action, and once for each phase before there is one */
    private lastAskedAction = -1;
    private lastAskedPhase: PhaseName | null = null;
    private disposed = false;

    public constructor(
        game: Game,
        playerId: string,
        persona: IBotPersona,
        client: ILlmClient,
        scheduler: IScheduler,
        handlers: IDiplomatHandlers,
        options: IDiplomatOptions = {}
    ) {
        this.game = game;
        this.playerId = playerId;
        this.persona = persona;
        this.scheduler = scheduler;
        this.handlers = handlers;
        this.errorMetadata = options.errorMetadata ?? {};
        this.ownDeeds = options.deeds ? null : new DeedLog(game);
        this.deeds = options.deeds ?? this.ownDeeds;
        this.ledger = new DealLedger(game, playerId, this.deeds);
        this.dealKeeper = new DealKeeper(this.ledger, persona, this.player);
        this.conversation = new TableConversation({
            game,
            playerId,
            client,
            systemPrompt: () => systemPromptFor(this.player, persona),
            notes: (view, table) => this.talk.notes(view, table),
            onError: (error) => handlers.onError(error),
        });
        this.talk = new TableTalk({
            game,
            playerId,
            persona,
            conversation: this.conversation,
            scheduler,
            ledger: this.ledger,
            deeds: this.deeds,
            // one that can't be heard has nobody to talk to
            people: handlers.say ? options.people ?? [] : [],
            random: options.random ?? Math.random,
        }, {
            say: (text, to) => handlers.say(text, to),
            onTypingChanged: (isTyping) => handlers.onTypingChanged?.(isTyping),
            onDealsChanged: () => handlers.onChanged?.(),
            onError: (error) => handlers.onError(error),
        });
    }

    /** How much each opponent counts for how they have treated the bot */
    public get grudges(): ReadonlyMap<string, number> {
        return grudgeWeights(this.player, this.deeds.deeds, this.ledger, this.persona.grudge);
    }

    /** A person at the table has said something in the chat that the bot may answer */
    public hear(line: IHeardLine): void {
        this.talk.hear(line);
    }

    /**
     * The plan to play by: the last one made, however the table has moved on since, until a whole round has gone by without
     * a new one. Null also when an undo went back to before the table it was made for.
     */
    public get stance(): IStance | null {
        const stance = this.lastStance;
        if (!stance || stance.actionNumber > this.game.actionNumber || stance.roundNumber < this.game.roundNumber - 1) {
            return null;
        }
        return stance;
    }

    /** Whether it is waiting for a plan from the model */
    public get isPlanning(): boolean {
        return this.request != null;
    }

    /** Why the last question got no plan: null when it got one */
    public get lastFailure(): IPlanFailure | null {
        return this._lastFailure;
    }

    /** How many questions in a row have got no plan, up to the last */
    public get failuresInARow(): number {
        return this._failuresInARow;
    }

    /** Called whenever the lobby has sent a new game state: asks for a new plan if the table has moved on since the last */
    public onStateChanged(): void {
        if (this.disposed || this.game.isEnded || this.player.isEliminated) {
            this.cancel();
            return;
        }
        this.talk.onStateChanged();
        if (this.game.actionNumber < this.lastAskedAction) {
            // undone: whatever it asked or was told about what came after is void
            this.conversation.forget();
            this.lastAskedAction = -1;
            this.lastAskedPhase = null;
            if (this.lastStance && this.lastStance.actionNumber > this.game.actionNumber) {
                this.lastStance = null;
            }
            if (this.request && this.request.actionNumber > this.game.actionNumber) {
                this.request.controller.abort();
                this.request = undefined;
            }
        }
        if (this.task || this.request || !this.wantsPlan) {
            // once the model has answered, it looks again
            return;
        }
        this.task = this.scheduler.setTimeout(() => {
            this.task = undefined;
            // not returned: the scheduler would wait for the model's answer when the server shuts down
            this.planAsync().catch((error) => this.handlers.onError(error));
        }, Diplomat.PlanDelayMs, { message: 'Diplomat: error while planning', metadata: this.errorMetadata });
    }

    /**
     * Asks the model for a plan for the table as it is now, and returns the stance to play by once it has answered: the
     * one before it if it failed, or if the game was undone or ended meanwhile
     */
    public async planAsync(): Promise<IStance | null> {
        if (this.disposed || this.game.isEnded) {
            return this.stance;
        }

        const request = { controller: new AbortController(), actionNumber: this.game.actionNumber };
        this.request = request;
        this.lastAskedAction = this.game.actionNumber;
        this.lastAskedPhase = this.game.currentPhase;
        this.handlers.onChanged?.();

        let asked = { roundNumber: this.game.roundNumber, actionNumber: this.game.actionNumber };
        const reply = await this.conversation.askAsync<IPlanAnswer | IPlanUpdateAnswer>({
            compose: ({ table, conversation }) => {
                // read when the model gets to it, which may be some actions later
                const { roundNumber, actionNumber } = this.game;
                asked = { roundNumber, actionNumber };
                request.actionNumber = actionNumber;
                this.lastAskedAction = actionNumber;
                this.lastAskedPhase = this.game.currentPhase;

                const whomToOffer = this.talk.whomToOffer();
                const proposalTo = [...table.handles.players].filter(([, player]) => whomToOffer.includes(player)).map(([handle]) => handle);
                const isUpdate = this.plannedIn === conversation && this.lastStance !== null;
                const buildSchema = isUpdate ? buildPlanUpdateSchema : buildPlanAnswerSchema;
                return {
                    kind: isUpdate ? PromptKind.Update : PromptKind.Plan,
                    maxTokens: isUpdate ? MAX_UPDATE_TOKENS : MAX_PLAN_TOKENS,
                    task: planTask(table, this.talk.speaking, { isUpdate, proposalTo }),
                    schema: buildSchema(readAnswerHandles(this.player, table), proposalTo, this.talk.giftsToSpeakOf),
                };
            },
            priority: LlmRequestPriority.Plan,
            temperature: PLAN_TEMPERATURE,
            signal: request.controller.signal,
        });
        if (this.request !== request) {
            // undone, or the bot is gone: the answer is about a table that never was
            return this.stance;
        }

        this.request = undefined;
        if (!reply) {
            return this.stance;
        }
        const { result, table, conversation } = reply;
        if (result.ok === true) {
            const answer = result.value;
            this.lastStance = 'news' in answer ? updateStance(this.lastStance, answer, table, asked) : buildStance(answer, table, asked);
            this.plannedIn = conversation;
            this._lastFailure = null;
            this._failuresInARow = 0;
            if (answer.proposal) {
                this.talk.propose(answer.proposal, table);
            }
        } else {
            this._lastFailure = { failure: result.failure, detail: result.detail };
            this._failuresInARow++;
        }
        this.handlers.onChanged?.();
        this.onStateChanged();
        return this.stance;
    }

    /** Stops for good: nothing it asked for comes back */
    public dispose(): void {
        this.disposed = true;
        this.cancel();
        this.conversation.dispose();
        this.talk.dispose();
        this.ledger.dispose();
        this.ownDeeds?.dispose();
    }

    private get player(): Player {
        return this.game.getPlayerById(this.playerId);
    }

    /**
     * In an action phase the bot isn't done with, when there has been an action since it last asked. And once in a regroup
     * phase, when everyone has drawn and chooses what to resource: that is the plan for the next round.
     */
    private get wantsPlan(): boolean {
        const { currentPhase, actionNumber } = this.game;
        const isNewPhase = currentPhase !== this.lastAskedPhase;
        switch (currentPhase) {
            case PhaseName.Action:
                return !this.player.passedActionPhase && (isNewPhase || actionNumber > this.lastAskedAction);
            case PhaseName.Regroup:
                return isNewPhase;
            default:
                return false;
        }
    }

    private cancel(): void {
        this.task?.cancel();
        this.task = undefined;
        this.request?.controller.abort();
        this.request = undefined;
    }
}
