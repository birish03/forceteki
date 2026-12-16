import type { Game } from '../core/Game';
import { GameCommand } from '../../gamenode/SocketCommands';
import type { IScheduledTask, IScheduler } from '../../utils/IScheduler';
import type { ILlmClient } from '../../utils/llm/LlmClient';
import type { IBotCommand, RandomSource } from './BotChoices';
import { BotPlayer } from './BotPlayer';
import { DeedLog } from './Deeds';
import type { ISpeaker } from './llm/ChatLines';
import { addresseeOf, callNames, playersNamedIn } from './llm/ChatLines';
import { Diplomat } from './llm/Diplomat';
import type { BotPersonaName } from './llm/Personas';
import { getBotPersona } from './llm/Personas';
import { createBotStrategy } from './strategies/BotStrategies';
import { BotStrategyName } from './strategies/BotStrategyName';
import type { IBotStrategy, IBotThinking, IBotThinkingBudget } from './strategies/IBotStrategy';

/** A seat a bot plays in a lobby's game (roadmap Track B, B3) */
export interface ILobbyBotSeat {
    playerId: string;
    strategy: BotStrategyName;

    /** Who a Diplomat is (Track L): it needs one to plan, and plays as Hard without */
    persona?: BotPersonaName;
}

/** What the driver needs from the lobby */
export interface ILobbyBotHandlers {

    /** Called after each bot move, to push the new state to everyone (which leads to the next move, if a bot has one) */
    afterMove(): void;

    /** Called with anything a bot's move threw */
    onError(error: Error): void;

    /** Called when a bot starts thinking about a move and when it stops ({@link LobbyBotDriver.thinkingPlayerId}) */
    onThinkingChanged?(): void;

    /**
     * Called when a Diplomat starts asking its model for a plan, gets one, or fails to, and when its deals change
     * ({@link LobbyBotDriver.diplomats})
     */
    onPlanChanged?(diplomat: Diplomat): void;

    /** Sends a bot's line to the table's chat (Track L, L4): without it, the bots keep silent */
    say?(playerId: string, text: string): void;

    /** Called when a bot starts or stops writing a line */
    onTypingChanged?(playerId: string, isTyping: boolean): void;

    /**
     * Called just before a bot's move is applied. The function it returns is called once the move has been applied, and
     * returns how much longer than usual the next move waits, in milliseconds (the slow mode's pause after damage)
     */
    watchMove?(playerId: string, command: IBotCommand): () => number;
}

export interface ILobbyBotDriverOptions {

    /** For the bots' random choices (default `Math.random`) */
    random?: RandomSource;

    /** Logged with an error a bot move throws, such as the lobby's id */
    errorMetadata?: Record<string, unknown>;

    /** Makes each seat's strategy from its name (default {@link createBotStrategy}); a spec may play one of its own */
    createStrategy?: typeof createBotStrategy;

    /** The language model the Diplomats ask (Track L): without one they play as Hard */
    llmClient?: ILlmClient | null;
}

/** The names bots get in a lobby, in order: the first one not taken. Each has " (bot)" after it, so nobody mistakes one for a person. */
const botNames = ['IG-88', '4-LOM', 'R5-D4', 'BT-1', 'K-2SO', 'AP-5', 'L3-37', 'C1-10P'];

/** The name for a new bot, given the names already in the lobby */
export function nextBotName(takenNames: readonly string[]): string {
    const taken = new Set(takenNames.map((name) => name.toLowerCase()));
    const name = botNames.map((droid) => `${droid} (bot)`).find((candidate) => !taken.has(candidate.toLowerCase()));
    return name ?? `Bot ${takenNames.length + 1} (bot)`;
}

/** The name of a Diplomat with this persona (Track L): its droid's own */
export function personaBotName(persona: BotPersonaName): string {
    return `${getBotPersona(persona).droidName} (bot)`;
}

/**
 * Plays the bot seats of one game in a lobby. After every new game state the lobby sends, it waits a moment (so the
 * people at the table can follow what happens) and then has one bot answer its prompt, if any bot has something to
 * answer. That answer leads to a new state, and so on, one bot move at a time, until only people have something to do.
 *
 * A bot that keeps answering the same prompt without getting anywhere concedes, rather than hold up the table: in a
 * Twin Suns game the others play on.
 */
export class LobbyBotDriver {
    /** How long a bot waits before each move, so that its moves can be followed at the table */
    public static readonly MoveDelayMs = 800;

    /** For so long after a bot has said something to a person, a line of theirs that names nobody goes to that bot */
    public static readonly ConversationMs = 90_000;

    /** Answers to one prompt after which a bot gives up and concedes (the self-play runs never needed more than a few) */
    public static readonly MaxAnswersToOnePrompt = 60;

    private readonly game: Game;
    private readonly bots: BotPlayer[];
    private readonly strategies: IBotStrategy[];

    /** The model's side of each Diplomat seat that has a model to ask (Track L) */
    public readonly diplomats: readonly Diplomat[];

    /** What the players do to each other, for the Diplomats' deals and grudges: null without any */
    private readonly deeds: DeedLog | null;

    /** Which Diplomat last talked to each person, by the person's id, and when */
    private readonly conversations = new Map<string, { diplomat: Diplomat; at: number }>();

    /** Whose turn it is to hear the next line said to nobody in particular */
    private nextListener = 0;
    private readonly scheduler: IScheduler;
    private readonly handlers: ILobbyBotHandlers;
    private readonly errorMetadata: Record<string, unknown>;
    private task?: IScheduledTask;

    /** A bot is thinking (Hard): no other move starts until it is done */
    private thinking = false;

    /** The slice the bot's thinking waits for: its task resumes it, and if the driver stops meanwhile it is told to stop */
    private nextSlice?: { task: IScheduledTask; resume: (goOn: boolean) => void };

    /** The lobby sent a new state while a bot was thinking: once it is done, the bots look again */
    private stateChangedWhileThinking = false;
    private nextBot = 0;
    private lastAnswered: { playerId: string; promptUuid: string; count: number } | null = null;
    private disposed = false;

    /** While paused, no move starts until {@link resume} or {@link step} (a game of bots someone watches) */
    private paused = false;

    /** A move came due while paused: it starts on {@link resume} */
    private moveWaiting = false;

    private moveDelayMs = LobbyBotDriver.MoveDelayMs;

    /** How much longer than {@link moveDelayMs} the move after the last one waits ({@link ILobbyBotHandlers.watchMove}) */
    private extraDelayMs = 0;

    /** The bot whose move is being decided, while it thinks (Hard) */
    private _thinkingPlayerId: string | null = null;

    /** The bot whose move is being decided, set once it starts thinking */
    private deciding: string | null = null;

    /** The bot a player asked to move now ({@link hurry}), until it has decided */
    private hurriedPlayerId: string | null = null;

    public constructor(
        game: Game,
        seats: readonly ILobbyBotSeat[],
        scheduler: IScheduler,
        handlers: ILobbyBotHandlers,
        options: ILobbyBotDriverOptions = {}
    ) {
        const createStrategy = options.createStrategy ?? createBotStrategy;
        const random = options.random ?? Math.random;
        this.game = game;
        this.scheduler = scheduler;
        this.handlers = handlers;
        this.errorMetadata = options.errorMetadata ?? {};
        const people = game.getPlayers().map((player) => player.id)
            .filter((playerId) => !seats.some((seat) => seat.playerId === playerId));
        const talkers = options.llmClient ? seats.filter((seat) => seat.strategy === BotStrategyName.Diplomat && seat.persona) : [];
        this.deeds = talkers.length > 0 ? new DeedLog(game) : null;
        this.diplomats = talkers.map((seat) => this.createDiplomat(seat, options.llmClient, people, random));
        this.strategies = seats.map((seat) => createStrategy(seat.strategy, {}, this.diplomats.find((diplomat) => diplomat.playerId === seat.playerId) ?? null));
        this.bots = seats.map((seat, index) => new BotPlayer(game, seat.playerId, this.strategies[index], random));
    }

    private createDiplomat(seat: ILobbyBotSeat, llmClient: ILlmClient, people: readonly string[], random: RandomSource): Diplomat {
        const diplomat: Diplomat = new Diplomat(this.game, seat.playerId, getBotPersona(seat.persona), llmClient, this.scheduler, {
            onChanged: () => this.handlers.onPlanChanged?.(diplomat),
            onError: (error) => this.handlers.onError(error),
            onTypingChanged: (isTyping) => this.handlers.onTypingChanged?.(seat.playerId, isTyping),
            ...(this.handlers.say && {
                say: (text: string, to: string | null) => {
                    if (to) {
                        this.conversations.set(to, { diplomat, at: this.scheduler.now() });
                    }
                    this.handlers.say(seat.playerId, text);
                },
            }),
        }, { errorMetadata: this.errorMetadata, deeds: this.deeds, people, random });
        return diplomat;
    }

    /**
     * Called with each line a player says in the table's chat, once it is there: the Diplomat it is to may answer. One to
     * someone else, or to the table, goes to the Diplomats it names. One to nobody in particular that names none goes to
     * whichever talked to them last, if that was just now, or else to one of them in turn.
     */
    public onChatLine(from: string, text: string): void {
        const isPerson = this.game.getPlayers().some((player) => player.id === from) && !this.bots.some((bot) => bot.playerId === from);
        if (this.disposed || this.diplomats.length === 0 || !isPerson) {
            return;
        }

        const speakers: ISpeaker[] = this.game.getPlayers().filter((player) => player.id !== from)
            .map((player) => this.diplomatOf(player.id)?.talk.speaker ?? { playerId: player.id, names: callNames(player) });
        const to = addresseeOf(text, speakers);
        if (this.diplomatOf(to)) {
            this.diplomatOf(to).hear({ from, text, to });
            return;
        }
        const named = playersNamedIn(text, speakers).map(({ playerId }) => this.diplomatOf(playerId))
            .filter((diplomat) => !!diplomat);
        if (to || named.length > 0) {
            named.forEach((diplomat) => diplomat.hear({ from, text, to }));
            return;
        }

        const conversation = this.conversations.get(from);
        if (conversation && this.scheduler.now() - conversation.at < LobbyBotDriver.ConversationMs) {
            conversation.diplomat.hear({ from, text, to: null, mayBeReply: true });
            return;
        }
        this.diplomats[this.nextListener % this.diplomats.length].hear({ from, text, to: null });
        this.nextListener++;
    }

    private diplomatOf(playerId: string): Diplomat | undefined {
        return this.diplomats.find((diplomat) => diplomat.playerId === playerId);
    }

    /** Called whenever the lobby has sent a new game state: a bot moves after {@link MoveDelayMs} if one has something to do */
    public onStateChanged(): void {
        // what the last move did lengthens only the wait for the move after it
        const extraDelayMs = this.extraDelayMs;
        this.extraDelayMs = 0;
        if (!this.disposed) {
            // each asks its model in the background, whatever the bots' moves are doing: no move waits for a plan
            this.diplomats.forEach((diplomat) => diplomat.onStateChanged());
        }
        if (this.thinking) {
            this.stateChangedWhileThinking = true;
            return;
        }
        if (this.disposed || this.task || this.game.isEnded) {
            return;
        }
        if (this.paused) {
            this.moveWaiting = true;
            return;
        }

        this.scheduleMove(this.moveDelayMs + extraDelayMs);
    }

    public get isPaused(): boolean {
        return this.paused;
    }

    /** The bot thinking about its move now (Hard), if any */
    public get thinkingPlayerId(): string | null {
        return this._thinkingPlayerId;
    }

    /**
     * A player asked the bot thinking about its move ({@link thinkingPlayerId}) to move now: it stops thinking at its next
     * slice and plays the best it has found. Returns whether a bot was thinking.
     */
    public hurry(): boolean {
        if (this._thinkingPlayerId == null || this.disposed) {
            return false;
        }
        this.hurriedPlayerId = this._thinkingPlayerId;
        return true;
    }

    /** How long a bot waits before each move, in milliseconds (default {@link MoveDelayMs}) */
    public get moveDelay(): number {
        return this.moveDelayMs;
    }

    /**
     * No move starts until {@link resume} or {@link step}. A bot already thinking about its move finishes it: pausing
     * holds the next one.
     */
    public pause(): void {
        this.paused = true;
        if (this.task) {
            this.task.cancel();
            this.task = undefined;
            this.moveWaiting = true;
        }
    }

    /** The bots move again, starting with any move that came due while paused */
    public resume(): void {
        this.paused = false;
        if (this.moveWaiting) {
            this.moveWaiting = false;
            this.onStateChanged();
        }
    }

    /**
     * While paused, one bot makes the move that is due, at once. Returns whether one started: not if the bots aren't
     * paused, one is already moving, or none has anything to do.
     */
    public step(): boolean {
        if (!this.paused || !this.moveWaiting || this.thinking || this.task || this.disposed || this.game.isEnded) {
            return false;
        }
        this.moveWaiting = false;
        this.scheduleMove(0);
        return true;
    }

    /** Sets how long a bot waits before each move, the move that is due included */
    public setMoveDelay(ms: number): void {
        this.moveDelayMs = ms;
        if (this.task) {
            this.task.cancel();
            this.scheduleMove(ms);
        }
    }

    /** The thinking budget of the bots that think (Hard): null when none does */
    public get thinkingBudget(): IBotThinkingBudget | null {
        return this.strategies.find((strategy) => strategy.thinkingBudget)?.thinkingBudget ?? null;
    }

    /** Changes the thinking budget of every bot that thinks (Hard), from its next decision on */
    public setThinkingBudget(budget: IBotThinkingBudget): void {
        for (const strategy of this.strategies) {
            strategy.setThinkingBudget?.(budget);
        }
    }

    private scheduleMove(delayMs: number): void {
        this.task = this.scheduler.setTimeout(() => this.startMove(), delayMs, {
            message: 'LobbyBotDriver: error during a bot move',
            metadata: this.errorMetadata,
        });
    }

    /** Stops the driver: nothing it scheduled runs afterwards */
    public dispose(): void {
        this.disposed = true;
        this.diplomats.forEach((diplomat) => diplomat.dispose());
        this.deeds?.dispose();
        this.task?.cancel();
        this.task = undefined;
        // a bot in the middle of thinking stops there
        const slice = this.nextSlice;
        this.nextSlice = undefined;
        slice?.task.cancel();
        slice?.resume(false);
    }

    /**
     * Starts the next move. A bot that thinks (Hard) spends its time in slices, each a task of the scheduler, so the move
     * as a whole is not a task the scheduler waits on: when the server shuts down it cancels the next slice, and the move
     * ends there rather than hold up the shutdown.
     */
    private startMove(): void {
        this.moveOneBotAsync().catch((error) => this.handlers.onError(error));
    }

    private async moveOneBotAsync(): Promise<void> {
        this.task = undefined;
        if (this.disposed || this.game.isEnded) {
            return;
        }

        // whoever has something to answer, taking turns when several do (setup choices are made by everyone at once). A
        // bot that thinks (Hard) yields while it does, and the lobby may send new states meanwhile: those wait until it
        // is done, rather than start another move
        let move: { bot: BotPlayer; command: IBotCommand } | null = null;
        this.thinking = true;
        this.stateChangedWhileThinking = false;
        try {
            for (let offset = 0; offset < this.bots.length && !move; offset++) {
                const bot = this.bots[(this.nextBot + offset) % this.bots.length];
                this.deciding = bot.playerId;
                const command = await this.decideAsync(bot);
                if (this.disposed || this.game.isEnded) {
                    return;
                }
                if (command) {
                    move = { bot, command };
                }
            }
        } finally {
            this.thinking = false;
            this.deciding = null;
            this.hurriedPlayerId = null;
            if (this._thinkingPlayerId) {
                this._thinkingPlayerId = null;
                this.handlers.onThinkingChanged?.();
            }
        }

        if (move) {
            this.nextBot = (this.bots.indexOf(move.bot) + 1) % this.bots.length;
            this.send(move.bot, move.command);
        } else if (this.stateChangedWhileThinking) {
            // the game moved on while a bot thought, and its prompt went with it: look again at the new state
            this.onStateChanged();
        }
    }

    /** How a bot that thinks spends its time: in slices, each a task of the lobby's scheduler, against its clock */
    private readonly thinkingClock: IBotThinking = {
        yieldAsync: () => new Promise<boolean>((resolve) => {
            if (this.disposed) {
                resolve(false);
                return;
            }
            if (this._thinkingPlayerId !== this.deciding) {
                this._thinkingPlayerId = this.deciding;
                this.handlers.onThinkingChanged?.();
            }
            const task = this.scheduler.setTimeout(() => {
                this.nextSlice = undefined;
                resolve(true);
            }, 1, {
                message: 'LobbyBotDriver: error while a bot was thinking',
                metadata: this.errorMetadata,
            });
            this.nextSlice = { task, resume: resolve };
        }),
        now: () => this.scheduler.now(),
        hurried: () => this.hurriedPlayerId != null && this.hurriedPlayerId === this.deciding,
    };

    /** The bot's next message, or null when it has nothing to answer (or the game moved on while it thought) */
    private async decideAsync(bot: BotPlayer): Promise<IBotCommand | null> {
        let choice;
        try {
            choice = await bot.decideAsync(this.thinkingClock);
        } catch (error) {
            this.handlers.onError(error);
            return this.giveUp(bot);
        }
        if (!choice) {
            return null;
        }

        const promptUuid = bot.player.currentPrompt().promptUuid;
        if (this.lastAnswered?.playerId === bot.playerId && this.lastAnswered.promptUuid === promptUuid) {
            this.lastAnswered.count++;
        } else {
            this.lastAnswered = { playerId: bot.playerId, promptUuid, count: 1 };
        }

        return this.lastAnswered.count > LobbyBotDriver.MaxAnswersToOnePrompt
            ? this.giveUp(bot)
            : choice.command;
    }

    /** A bot that cannot find a way on concedes, once: an eliminated player has nothing more to answer */
    private giveUp(bot: BotPlayer): IBotCommand | null {
        if (bot.player.isEliminated) {
            return null;
        }
        this.lastAnswered = null;
        return { command: GameCommand.Concede, args: [] };
    }

    private send(bot: BotPlayer, command: IBotCommand): void {
        const moveApplied = this.watching(() => this.handlers.watchMove?.(bot.playerId, command));
        try {
            bot.sendCommand(command);
        } catch (error) {
            // as for a player's message that throws (Lobby.onGameMessage), the error is recorded and no state is pushed
            this.handlers.onError(error);
            return;
        }
        this.extraDelayMs = (moveApplied && this.watching(moveApplied)) ?? 0;
        this.handlers.afterMove();
    }

    /** Runs what watches a move ({@link ILobbyBotHandlers.watchMove}): if it throws, the error is recorded and the move goes on unwatched */
    private watching<T>(watch: () => T): T | undefined {
        try {
            return watch();
        } catch (error) {
            this.handlers.onError(error);
            return undefined;
        }
    }
}
