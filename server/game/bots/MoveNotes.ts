import * as fs from 'fs';
import * as path from 'path';
import type { Game } from '../core/Game';
import type { ISerializedGameState } from '../Interfaces';
import type { GameCommand } from '../../gamenode/SocketCommands';
import type { IBotChoice, IBotCommand } from './BotChoices';
import { listBotChoices } from './BotChoices';
import { gameLogLines } from './GameLogText';

// Track B, B6: notes a person writes during a game against bots, each with the board, so that it can become a test
// position. "My move": why they are about to make a move, and the move they then make. "Bad bot move": what a bot just
// did wrong, with the board before its last few moves. Written to a folder on the server's machine
// (`BOT_NOTES_DIR`, the play test's), as JSON for tests and a line in a day's list for people to read.

export enum MoveNoteKind {

    /** Why the person is about to make their next move; the move they make is added when they make it */
    Mine = 'mine',

    /** What a bot's last move should have been */
    BotMove = 'botMove',
}

/** How long a note may be, in characters */
export const MAX_MOVE_NOTE_LENGTH = 1000;

/** The moves of the person who noted theirs that the note keeps, after it is written */
const MOVES_AFTER_A_NOTE = 6;

/** The bots' latest moves kept, for a note on a bad one */
const BOT_MOVES_KEPT = 6;

/** The game log's latest lines in a note */
const LOG_LINES = 15;

/** A move, as a note has it */
export interface INotedMove {

    /** Who moved: a bot's name, or "the person who wrote the note" */
    by: string;

    /** The prompt they answered */
    prompt: string;

    /** Every answer they had, as labels */
    choices: string[];

    /** The answer they gave: a choice's label, or the command itself when no choice matches it */
    chose: string;
    command: IBotCommand;

    /** A bot's move: the board just before it, from the bot's seat (the bot is player1) */
    board?: ISerializedGameState;
}

/** A note, as it is written to its file */
export interface IMoveNote {
    kind: MoveNoteKind;
    text: string;
    written: string;
    round: number;
    phase: string;

    /** The board when the note was written: the person who wrote it is player1 (the others clockwise from them) */
    board: ISerializedGameState;

    /** The answers the person had then */
    choices: string[];

    /** "My move": the person's moves after the note. "Bad bot move": the bots' last moves, the latest last. */
    moves: INotedMove[];

    /** The game log's last lines when the note was written */
    log: string[];
}

interface IOpenNote {
    note: IMoveNote;
    file: string;
}

/** A prompt's title as text: its menu's title, or else its own */
function promptText(prompt: { menuTitle?: unknown; promptTitle?: unknown }): string {
    const title = prompt.menuTitle || prompt.promptTitle;
    return typeof title === 'string' ? title : JSON.stringify(title ?? '');
}

/** The notes of a server's games: one for a server, with the folder to write them to */
export class MoveNotes {
    private readonly folder: string;
    private readonly now: () => Date;

    /** By game and player: the note whose writer's next moves are still being added to it */
    private readonly openNotes = new Map<string, IOpenNote>();

    /** By game: the bots' latest moves, the latest last */
    private readonly botMoves = new Map<string, INotedMove[]>();

    public constructor(folder: string, now: () => Date = () => new Date()) {
        this.folder = folder;
        this.now = now;
    }

    /**
     * Writes a note of a player's, with the board as it is, and returns the file's path. A note on their own move is kept
     * open, and their next moves are added to it as they make them ({@link onPlayerCommand}).
     */
    public addNote(game: Game, playerId: string, kind: MoveNoteKind, text: string): string {
        const written = this.now();
        const note: IMoveNote = {
            kind,
            text: text.trim().slice(0, MAX_MOVE_NOTE_LENGTH),
            written: written.toISOString(),
            round: game.roundNumber,
            phase: game.currentPhase ?? '',
            board: game.captureGameState(playerId),
            choices: this.choicesOf(game, playerId).map((choice) => choice.label),
            moves: kind === MoveNoteKind.BotMove ? [...(this.botMoves.get(game.id) ?? [])] : [],
            log: gameLogLines(game).slice(-LOG_LINES),
        };
        // by the day and time where the server runs, which is where the person reads them
        const two = (value: number) => String(value).padStart(2, '0');
        const day = path.join(this.folder, `${written.getFullYear()}-${two(written.getMonth() + 1)}-${two(written.getDate())}`);
        const time = `${two(written.getHours())}${two(written.getMinutes())}${two(written.getSeconds())}`;
        const file = this.freePath(day, `${time}-${kind}`);
        this.write(file, note);
        fs.appendFileSync(path.join(day, 'notes.md'), `- ${time.slice(0, 2)}:${time.slice(2, 4)}, ${note.round > 0 ? `round ${note.round}` : 'setup'}, ${kind === MoveNoteKind.Mine ? 'my move' : 'bad bot move'}: ${note.text.replace(/\s+/g, ' ')} (${path.basename(file)})\n`);
        if (kind === MoveNoteKind.Mine) {
            this.openNotes.set(`${game.id}:${playerId}`, { note, file });
        }
        return file;
    }

    /** Before a player's command is applied: adds it to their open note on their own move, if they have one */
    public onPlayerCommand(game: Game, playerId: string, command: GameCommand, args: unknown[]): void {
        const key = `${game.id}:${playerId}`;
        const open = this.openNotes.get(key);
        if (!open) {
            return;
        }
        if (game.roundNumber !== open.note.round) {
            this.openNotes.delete(key);
            return;
        }
        open.note.moves.push(this.notedMove(game, playerId, 'the person who wrote the note', { command, args }));
        this.write(open.file, open.note);
        if (open.note.moves.length >= MOVES_AFTER_A_NOTE) {
            this.openNotes.delete(key);
        }
    }

    /** Before a bot's command is applied: keeps it, with the board before it, for a note on a bad move */
    public onBotMove(game: Game, playerId: string, command: IBotCommand): void {
        const moves = this.botMoves.get(game.id) ?? [];
        const move = this.notedMove(game, playerId, game.getPlayerById(playerId).name, command);
        moves.push({ ...move, board: game.captureGameState(playerId) });
        this.botMoves.set(game.id, moves.slice(-BOT_MOVES_KEPT));
    }

    /** Forgets what it keeps of a game that has ended */
    public forgetGame(gameId: string): void {
        this.botMoves.delete(gameId);
        for (const key of [...this.openNotes.keys()].filter((key) => key.startsWith(`${gameId}:`))) {
            this.openNotes.delete(key);
        }
    }

    private notedMove(game: Game, playerId: string, by: string, command: IBotCommand): INotedMove {
        const choices = this.choicesOf(game, playerId);
        const args = command.args ?? [];
        const matching = choices.find((choice) => choice.command.command === command.command &&
          JSON.stringify(choice.command.args) === JSON.stringify(args.slice(0, choice.command.args.length)));
        return {
            by,
            prompt: promptText(game.getPlayerById(playerId).currentPrompt()),
            choices: choices.map((choice) => choice.label),
            chose: matching?.label ?? `${command.command}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`,
            command: { command: command.command, args },
        };
    }

    private choicesOf(game: Game, playerId: string): IBotChoice[] {
        try {
            return listBotChoices(game.getPlayerById(playerId), () => 0.5);
        } catch {
            return [];
        }
    }

    /** A file in the folder by that name, numbered if one has it already (two notes in a second) */
    private freePath(folder: string, name: string): string {
        let file = path.join(folder, `${name}.json`);
        for (let copy = 2; fs.existsSync(file); copy++) {
            file = path.join(folder, `${name}-${copy}.json`);
        }
        return file;
    }

    private write(file: string, note: IMoveNote): void {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(note, null, 1));
    }
}
