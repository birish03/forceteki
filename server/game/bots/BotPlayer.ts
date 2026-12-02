import type { Game } from '../core/Game';
import type { Player } from '../core/Player';
import type { IBotChoice, IBotCommand, RandomSource } from './BotChoices';
import { listBotChoices } from './BotChoices';
import type { IBotStrategy } from './strategies/IBotStrategy';

/**
 * One seat played by a bot (roadmap Track B). It reads its player's prompt and, when there is something to answer,
 * picks one of the legal answers with its strategy and sends it to the game as a player's browser would.
 */
export class BotPlayer {
    public readonly playerId: string;
    private readonly game: Game;
    private readonly strategy: IBotStrategy;
    private readonly random: RandomSource;
    private lastPromptUuid: string | null = null;
    private answersToThisPrompt = 0;

    public constructor(game: Game, playerId: string, strategy: IBotStrategy, random: RandomSource) {
        this.game = game;
        this.playerId = playerId;
        this.strategy = strategy;
        this.random = random;
    }

    public get player(): Player {
        return this.game.getPlayerById(this.playerId);
    }

    /** The legal answers to the bot's current prompt: empty while it waits for another player */
    public getChoices(): IBotChoice[] {
        return listBotChoices(this.player, this.random);
    }

    /**
     * Picks an answer to the current prompt, or null when there is nothing to answer. Doesn't send it: see
     * {@link sendCommand}, which the caller uses so that a server can route it like any player's message.
     */
    public decide(): IBotChoice | null {
        // when backing out is all it could do (e.g. take back resources it has confirmed while the others choose), the bot
        // is in effect waiting
        const choices = this.getChoices();
        if (choices.every((choice) => choice.isCancel)) {
            return null;
        }

        const promptUuid = this.player.currentPrompt().promptUuid;
        if (promptUuid !== this.lastPromptUuid) {
            this.lastPromptUuid = promptUuid;
            this.answersToThisPrompt = 0;
        }

        const choice = this.strategy.choose(choices, {
            game: this.game,
            player: this.player,
            random: this.random,
            answersToThisPrompt: this.answersToThisPrompt,
        });
        this.answersToThisPrompt++;
        return choice;
    }

    /** Sends a command to the game the way the Lobby sends a player's message (`Lobby.onGameMessage`): the command, then continue */
    public sendCommand(command: IBotCommand): void {
        // the bots' commands are all methods of Game that take the player's id first, as the Lobby calls them
        const handler = (this.game as unknown as Record<string, (playerId: string, ...args: unknown[]) => unknown>)[command.command];
        handler.call(this.game, this.playerId, ...command.args);
        this.game.continue();
    }
}
