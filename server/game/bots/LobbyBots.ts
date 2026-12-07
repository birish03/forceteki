import type { Game } from '../core/Game';
import { GameCommand } from '../../gamenode/SocketCommands';
import type { IScheduledTask, IScheduler } from '../../utils/IScheduler';
import type { IBotCommand, RandomSource } from './BotChoices';
import { BotPlayer } from './BotPlayer';
import { createBotStrategy } from './strategies/BotStrategies';
import type { BotStrategyName } from './strategies/BotStrategyName';
import type { IBotStrategy, IBotThinking } from './strategies/IBotStrategy';

/** A seat a bot plays in a lobby's game (roadmap Track B, B3) */
export interface ILobbyBotSeat {
    playerId: string;
    strategy: BotStrategyName;
}

/** What the driver needs from the lobby */
export interface ILobbyBotHandlers {

    /** Called after each bot move, to push the new state to everyone (which leads to the next move, if a bot has one) */
    afterMove(): void;

    /** Called with anything a bot's move threw */
    onError(error: Error): void;
}

export interface ILobbyBotDriverOptions {

    /** For the bots' random choices (default `Math.random`) */
    random?: RandomSource;

    /** Logged with an error a bot move throws, such as the lobby's id */
    errorMetadata?: Record<string, unknown>;

    /** Makes each seat's strategy from its name (default {@link createBotStrategy}); a spec may play one of its own */
    createStrategy?: (name: BotStrategyName) => IBotStrategy;
}

/** The names bots get in a lobby, in order: the first one not taken. Each has " (bot)" after it, so nobody mistakes one for a person. */
const botNames = ['IG-88', '4-LOM', 'R5-D4', 'BT-1', 'K-2SO', 'AP-5', 'L3-37', 'C1-10P'];

/** The name for a new bot, given the names already in the lobby */
export function nextBotName(takenNames: readonly string[]): string {
    const taken = new Set(takenNames.map((name) => name.toLowerCase()));
    const name = botNames.map((droid) => `${droid} (bot)`).find((candidate) => !taken.has(candidate.toLowerCase()));
    return name ?? `Bot ${takenNames.length + 1} (bot)`;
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

    /** Answers to one prompt after which a bot gives up and concedes (the self-play runs never needed more than a few) */
    public static readonly MaxAnswersToOnePrompt = 60;

    private readonly game: Game;
    private readonly bots: BotPlayer[];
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
        this.bots = seats.map((seat) => new BotPlayer(game, seat.playerId, createStrategy(seat.strategy), random));
        this.scheduler = scheduler;
        this.handlers = handlers;
        this.errorMetadata = options.errorMetadata ?? {};
    }

    /** Called whenever the lobby has sent a new game state: a bot moves after {@link MoveDelayMs} if one has something to do */
    public onStateChanged(): void {
        if (this.thinking) {
            this.stateChangedWhileThinking = true;
            return;
        }
        if (this.disposed || this.task || this.game.isEnded) {
            return;
        }

        this.task = this.scheduler.setTimeout(() => this.startMove(), LobbyBotDriver.MoveDelayMs, {
            message: 'LobbyBotDriver: error during a bot move',
            metadata: this.errorMetadata,
        });
    }

    /** Stops the driver: nothing it scheduled runs afterwards */
    public dispose(): void {
        this.disposed = true;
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
        try {
            bot.sendCommand(command);
        } catch (error) {
            // as for a player's message that throws (Lobby.onGameMessage), the error is recorded and no state is pushed
            this.handlers.onError(error);
            return;
        }
        this.handlers.afterMove();
    }
}
