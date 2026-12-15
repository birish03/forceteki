import * as fs from 'fs';
import * as path from 'path';
import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import type { IMoveNote } from '../../../server/game/bots/MoveNotes';
import { MoveNoteKind } from '../../../server/game/bots/MoveNotes';
import type { IHardStrategyOptions } from '../../../server/game/bots/strategies/HardStrategy';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import type { ISerializedGameState } from '../../../server/game/Interfaces';

// Track B, B6: the notes a player wrote in the play test (the Note box, `MoveNotes`), each set up as a test position for
// Hard. At a note on the player's own move: would Hard have made the move they made? At a note on a bad bot move: does
// Hard still make that move? Each version of Hard below answers, and the report goes beside the notes (agreement.md).
// The notes are on the PC that runs the play test, not in the repo, so this runs only when told where they are:
//
//   BOT_NOTES_DIR=C:/karabast/play-test/notes npm run jasmine -- build/test/scenarios/Bots/NotePositions.spec.js
//
// A position is the board as the note saved it, in the action phase, with the player (or the bot) as player1 and given
// the initiative, so that it is theirs to act: the setup makes the player with the initiative act first. Notes on
// other prompts (a mulligan, a target) are left out: a board can't be set up in the middle of a prompt.

/** The versions of Hard asked, by name */
const versions: Readonly<Record<string, IHardStrategyOptions>> = {
    'Hard as it was': {},
    'Hard reading the cards': { cardProfiles: true, weights: { cardThreat: 1, cardKeep: 1 } },
};

interface INotePosition {
    file: string;
    note: IMoveNote;

    /** The board to set up: the note's own, or the one before the bot's last action */
    board: ISerializedGameState;

    /** The action taken there, a label an answer: the player's (to agree with) or the bot's (to change) */
    chosen: string[];
}

/** The action window's prompt (`ActionWindow`): a move made at it starts an action */
const ACTION_PROMPT = 'Choose an action';

/** The answers of one action, from the move at `start` that starts it: that actor's moves up to their next action, or another's move */
function actionFrom(moves: IMoveNote['moves'], start: number): string[] {
    const action = [moves[start].chose];
    for (let index = start + 1; index < moves.length && moves[index].by === moves[start].by && moves[index].prompt !== ACTION_PROMPT; index++) {
        action.push(moves[index].chose);
    }
    return action;
}

/** Every note in the folder, as a position, oldest first */
function notePositions(folder: string): INotePosition[] {
    const positions: INotePosition[] = [];
    const files = fs.readdirSync(folder, { recursive: true }).map(String)
        .filter((file) => file.endsWith('.json'))
        .sort();
    for (const file of files) {
        const note: IMoveNote = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
        // the player's first move after the note, or the bot's last action
        const start = note.kind === MoveNoteKind.Mine
            ? (note.moves[0]?.prompt === ACTION_PROMPT ? 0 : -1)
            : note.moves.map((move) => move.prompt).lastIndexOf(ACTION_PROMPT);
        const board = note.kind === MoveNoteKind.Mine ? note.board : note.moves[start]?.board;
        if (start >= 0 && board?.phase === 'action') {
            positions.push({ file, note, board, chosen: actionFrom(note.moves, start) });
        }
    }
    return positions;
}

/** The board with player1 to act: the initiative is theirs, and nobody else's */
function withPlayer1ToAct(board: ISerializedGameState): ISerializedGameState {
    const copy = structuredClone(board);
    for (const key of ['player1', 'player2', 'player3', 'player4']) {
        if (copy[key]) {
            copy[key].hasInitiative = key === 'player1';
        }
    }
    return copy;
}

describe('Note positions', function () {
    const folder = process.env.BOT_NOTES_DIR;
    if (!folder) {
        it('are read from the play test\'s notes folder', function () {
            pending('BOT_NOTES_DIR is not set: the notes are on the PC that runs the play test');
        });
        return;
    }

    integration(function (contextRef) {
        /** By version, how many positions it took the same whole action at, the same first answer, or another */
        const tally = new Map(Object.keys(versions).map((version) => [version, { whole: 0, first: 0, other: 0 }]));
        const report: string[] = [];

        afterAll(function () {
            const summary = [...tally].map(([version, { whole, first, other }]) =>
                `- ${version}: the same action at ${whole} of ${whole + first + other}, the same first answer only at ${first}`);
            fs.writeFileSync(path.join(folder, 'agreement.md'), ['# Hard at the notes\' positions', '', ...summary, '', ...report, ''].join('\n'));
        });

        for (const position of notePositions(folder)) {
            const mine = position.note.kind === MoveNoteKind.Mine;
            for (const [version, options] of Object.entries(versions)) {
                it(`${position.file}, ${version}: ${position.note.text.slice(0, 60)}`, async function () {
                    await contextRef.setupTestAsync(withPlayer1ToAct(position.board));
                    const { context } = contextRef;
                    context.ignoreUnresolvedActionPhasePrompts = true;

                    // the bot's whole action: it answers until it has nothing left to answer (the next player's turn)
                    const bot = new BotPlayer(context.game, context.player1.player.id, new HardStrategy(options), seedrandom(position.file));
                    const action: string[] = [];
                    for (let choice = bot.decide(); choice && action.length < 30; choice = bot.decide()) {
                        action.push(choice.label);
                        bot.sendCommand(choice.command);
                    }

                    const same = (index: number) => action[index] === position.chosen[index];
                    const count = tally.get(version);
                    let verdict: string;
                    if (action.length === position.chosen.length && action.every((_, index) => same(index))) {
                        count.whole++;
                        verdict = mine ? 'agrees' : 'makes the same move';
                    } else if (same(0)) {
                        count.first++;
                        verdict = mine ? 'agrees on the first answer' : 'starts the same move';
                    } else {
                        count.other++;
                        verdict = mine ? 'differs' : 'makes another move';
                    }
                    report.push(`- ${position.file} (${mine ? 'my move' : 'bad bot move'}: "${position.note.text.replace(/\s+/g, ' ')}"): ` +
                      `${mine ? 'the player' : 'the bot'}: ${position.chosen.join(' → ')}. ${version} ${verdict}: ${action.join(' → ') || '(nothing)'}`);
                });
            }
        }
    });
});
