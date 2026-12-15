import type { Game } from '../core/Game';
import type { Player } from '../core/Player';
import type { IBotChoice, IBotCommand, RandomSource } from './BotChoices';
import { listBotChoices } from './BotChoices';
import type { IBotDecisionContext, IBotStrategy, IBotThinking } from './strategies/IBotStrategy';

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

    /** Where it is now, as of its latest look at its choices (see {@link situationOf}) */
    private situation = '';

    /** The answers it has given since the game's log last grew, by where it gave them */
    private answersSinceProgress = new Map<string, Set<string>>();

    /** How long the game's log was then */
    private logLengthAtProgress = -1;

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
        const choices = this.choicesToAnswer();
        if (!choices) {
            return null;
        }

        const choice = this.strategy.choose(choices, this.decisionContext());
        this.answered(choice);
        return choice;
    }

    /**
     * As {@link decide}, but a strategy that thinks (Hard) does so in slices, yielding with `thinking` in between. Null
     * also when the game moved on while it thought: its prompt is no longer there to answer.
     */
    public async decideAsync(thinking: IBotThinking): Promise<IBotChoice | null> {
        const choices = this.choicesToAnswer();
        if (!choices) {
            return null;
        }

        const choice = this.strategy.chooseAsync
            ? await this.strategy.chooseAsync(choices, this.decisionContext(), thinking)
            : this.strategy.choose(choices, this.decisionContext());
        if (choice) {
            this.answered(choice);
        }
        return choice;
    }

    /** The legal answers to the bot's prompt, or null when there is nothing to answer */
    private choicesToAnswer(): IBotChoice[] | null {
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
        return this.withoutAnswersGoingNowhere(choices);
    }

    /**
     * The choices less the answers it has already given here since anything happened (since the game's log last grew).
     * Back where it was with nothing done meanwhile, the same answer would only lead round the same circle again, as
     * choosing an attacker and then backing out of its attack would. Never all of them: if it has given every one, it
     * may give any.
     */
    private withoutAnswersGoingNowhere(choices: IBotChoice[]): IBotChoice[] {
        const logLength = this.game.messages.length;
        if (logLength !== this.logLengthAtProgress) {
            this.logLengthAtProgress = logLength;
            this.answersSinceProgress.clear();
        }
        this.situation = this.situationOf(choices);
        const given = this.answersSinceProgress.get(this.situation);
        if (!given) {
            return choices;
        }
        const fresh = choices.filter((choice) => !given.has(BotPlayer.keyOf(choice)));
        return fresh.length > 0 ? fresh : choices;
    }

    /** Where it is: its prompt, and the choices it has there (with which are selected) */
    private situationOf(choices: IBotChoice[]): string {
        const prompt = this.player.currentPrompt();
        const listed = choices.map((choice) => `${BotPlayer.keyOf(choice)}${choice.selected ? '+' : ''}`).join('|');
        return `${prompt.menuTitle ?? ''}#${prompt.promptTitle ?? ''}#${listed}`;
    }

    private static keyOf(choice: IBotChoice): string {
        return `${choice.kind}:${choice.cardUuid ?? ''}:${choice.label}`;
    }

    private answered(choice: IBotChoice): void {
        this.answersToThisPrompt++;
        const given = this.answersSinceProgress.get(this.situation) ?? new Set<string>();
        given.add(BotPlayer.keyOf(choice));
        this.answersSinceProgress.set(this.situation, given);
    }

    private decisionContext(): IBotDecisionContext {
        return {
            game: this.game,
            player: this.player,
            random: this.random,
            answersToThisPrompt: this.answersToThisPrompt,
        };
    }

    /** Sends a command to the game the way the Lobby sends a player's message (`Lobby.onGameMessage`): the command, then continue */
    public sendCommand(command: IBotCommand): void {
        // the bots' commands are all methods of Game that take the player's id first, as the Lobby calls them
        const handler = (this.game as unknown as Record<string, (playerId: string, ...args: unknown[]) => unknown>)[command.command];
        handler.call(this.game, this.playerId, ...command.args);
        this.game.continue();
    }
}
