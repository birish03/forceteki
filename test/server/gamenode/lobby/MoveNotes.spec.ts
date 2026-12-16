import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { CardPool, SwuGameFormat } from '../../../../server/game/core/Constants';
import { PromptType } from '../../../../server/game/core/gameSteps/PromptInterfaces';
import type { IMoveNote } from '../../../../server/game/bots/MoveNotes';
import { MoveNoteKind } from '../../../../server/game/bots/MoveNotes';
import { LobbyBotDriver } from '../../../../server/game/bots/LobbyBots';
import { CommandRejectionReason, LobbyCommand } from '../../../../server/gamenode/SocketCommands';
import { twinSunsBestOfOne } from '../../../helpers/server/MatchConfigs';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

/**
 * Track B, B6: on a server that keeps them (`BOT_NOTES_DIR`, the play test's), a player of a game against bots writes notes
 * on moves, each saved with the board so that it can become a test position (`MoveNotes`): why they are about to make their
 * next move, which is added when they make it, or what a bot's last move should have been, with the bots' last moves.
 */
describe('Move notes', function () {
    const folder = path.join(os.tmpdir(), `forceteki-move-notes-${process.pid}`);

    /** Every note the server has written, oldest first, and the lines of the lists for people to read */
    function notesWritten(): { notes: IMoveNote[]; lists: string[] } {
        const files = fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).map(String) : [];
        return {
            notes: files.filter((file) => file.endsWith('.json')).sort()
                .map((file) => JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'))),
            lists: files.filter((file) => file.endsWith('notes.md'))
                .flatMap((file) => fs.readFileSync(path.join(folder, file), 'utf8').trim()
                    .split('\n')),
        };
    }

    beforeEach(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    afterAll(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    /** A private Twin Suns game of its owner against three bots that play by the rules, until the owner's mulligan */
    async function gameAgainstBotsAsync(harness: ServerTestHarness): Promise<TestClient> {
        const deck = harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });
        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck, isPrivate: true });
        for (let bot = 0; bot < 3; bot++) {
            await owner.addBotAsync('rules');
        }
        await owner.setReadyStatusAsync(true);
        await owner.startGameAsync();

        // the initiative is chosen by one player; when that is a bot, it is the bots' first move
        if (owner.prompt.promptType === PromptType.Initiative) {
            await owner.clickButtonAsync('Yourself');
        }
        await letBotsMoveAsync(harness, owner);
        expect(owner.rejections).toEqual([]);
        return owner;
    }

    /** Lets the bots move until none of them has anything to do: each bot move sends everyone a new state */
    async function letBotsMoveAsync(harness: ServerTestHarness, client: TestClient): Promise<void> {
        for (let moves = 0; moves < 100; moves++) {
            const before = client.receivedEvents('gamestate').length;
            await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);
            if (client.receivedEvents('gamestate').length === before) {
                return;
            }
        }
        throw new Error('the bots were still moving after 100 moves');
    }

    serverIntegration(function (contextRef) {
        it('are not kept by a server without a folder for them: its players have no note box', async function () {
            const owner = await gameAgainstBotsAsync(contextRef.harness);

            await owner.noteMoveAsync(MoveNoteKind.Mine, 'keeping this hand');

            expect(owner.lobbyState.moveNotesAllowed).toBeFalse();
            expect(owner.rejections).toEqual([{ command: LobbyCommand.NoteMove, reason: CommandRejectionReason.NotAllowed }]);
            expect(notesWritten().notes).toEqual([]);
        });
    }, { config: { botsEnabled: true } });

    serverIntegration(function (contextRef) {
        it('are offered to the players of a game', async function () {
            const owner = await gameAgainstBotsAsync(contextRef.harness);

            expect(owner.lobbyState.moveNotesAllowed).toBeTrue();
        });

        it('on a player\'s own move keep the board as they see it, their choices, and the moves they make next', async function () {
            const owner = await gameAgainstBotsAsync(contextRef.harness);
            const handSize = owner.hand.length;

            await owner.noteMoveAsync(MoveNoteKind.Mine, 'two leaders that want a long game:\nkeeping this hand');
            await owner.clickButtonAsync('Keep');

            const { notes: [note], lists } = notesWritten();
            expect(owner.rejections).toEqual([]);
            expect(note.kind).toBe(MoveNoteKind.Mine);
            expect(note.text).toBe('two leaders that want a long game:\nkeeping this hand');
            expect(note.board.player1.hand).toHaveSize(handSize);
            expect(note.choices).toContain('Keep');
            expect(note.moves.map((move) => move.chose)).toEqual(['Keep']);
            expect(lists).toEqual([jasmine.stringMatching(/setup, my move: two leaders that want a long game: keeping this hand \(.+\.json\)$/)]);
        });

        it('on a bot\'s move keep the bots\' last moves, each with the board before it', async function () {
            const owner = await gameAgainstBotsAsync(contextRef.harness);
            await owner.clickButtonAsync('Keep');
            await letBotsMoveAsync(contextRef.harness, owner);

            await owner.noteMoveAsync(MoveNoteKind.BotMove, 'should have mulliganed');

            const { notes: [note] } = notesWritten();
            expect(owner.rejections).toEqual([]);
            expect(note.kind).toBe(MoveNoteKind.BotMove);
            expect(note.moves.length).toBeGreaterThan(0);
            for (const move of note.moves) {
                expect(move.by).toMatch(/\(bot\)/);
                expect(move.board.player1).toBeDefined();
            }
        });

        it('are refused with no text, or of a kind there is not', async function () {
            const owner = await gameAgainstBotsAsync(contextRef.harness);

            await owner.noteMoveAsync(MoveNoteKind.Mine, '  ');
            await owner.noteMoveAsync('aboutTheWeather', 'sunny');

            expect(owner.rejections).toEqual([
                { command: LobbyCommand.NoteMove, reason: CommandRejectionReason.InvalidArguments },
                { command: LobbyCommand.NoteMove, reason: CommandRejectionReason.InvalidArguments },
            ]);
            expect(notesWritten().notes).toEqual([]);
        });
    }, { config: { botsEnabled: true, moveNotesFolder: folder } });
});
