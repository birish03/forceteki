// Track B, B4 groundwork (2026-12-07): what one simulated action costs. Plays self-play 2v2 games with Normal bots
// until bot1 starts an action in round N, then for each of bot1's legal actions plays it out (bot1 answering its own
// follow-up prompts with Normal) and rolls the game back with the undo machinery, timing both and checking the board
// comes back exactly. A prototype of the Hard bot's inner loop, not production code: see B4-HARD-BOTS-HANDOFF.md.
// `identical=false` comes only from the undo's chat line and the prompt's `playerIsNewlyActive` flag (the DIFF lines
// after the first rollback show them); the board itself comes back exactly.
//
//   npm run build
//   node long-term-project-docs/twin-suns-fork/tools/bot-lookahead-timing.js [seed] [round]
const path = require('path');

const root = path.join(__dirname, '../../..');
const B = path.join(root, 'build/server');
const seedrandom = require(path.join(root, 'node_modules/seedrandom'));
const { Game } = require(path.join(B, 'game/core/Game'));
const { CardPool, SwuGameFormat, SnapshotType } = require(path.join(B, 'game/core/Constants'));
const { UndoMode } = require(path.join(B, 'game/core/snapshot/SnapshotManager'));
const { Randomness } = require(path.join(B, 'game/core/Randomness'));
const { getUserWithDefaultsSet } = require(path.join(B, 'Settings'));
const { NoopScheduler } = require(path.join(B, 'utils/NoopScheduler'));
const { LocalFolderCardDataGetter } = require(path.join(B, 'utils/cardData/LocalFolderCardDataGetter'));
const { DeckValidator } = require(path.join(B, 'utils/deck/DeckValidator'));
const { Deck } = require(path.join(B, 'utils/deck/Deck'));
const { buildTestDecklist } = require(path.join(B, 'utils/deck/TestDecklistBuilder'));
const { BotPlayer } = require(path.join(B, 'game/bots/BotPlayer'));
const { createBotStrategy } = require(path.join(B, 'game/bots/strategies/BotStrategies'));

const ms = (t) => Number(process.hrtime.bigint() - t) / 1e6;

(async () => {
    const seed = process.argv[2] ?? 'la1';
    const targetRound = Number(process.argv[3] ?? 4);
    const cardDataGetter = await LocalFolderCardDataGetter.createAsync(path.join(root, 'test/json'), false);
    const deckValidator = await DeckValidator.createAsync(cardDataGetter);
    const ids = ['bot1', 'bot2', 'bot3', 'bot4'];
    const decks = ids.map((id) => buildTestDecklist(deckValidator, { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited, name: id, randomness: new Randomness(`${seed}:${id}:deck`) }));
    const router = { id: 'm', handleError: (_g, e) => {
        throw e;
    }, handleSerializationFailure: () => undefined, handleGameEnd: () => undefined, handleUndoGameEnd: () => undefined };
    const game = new Game({
        id: 'm', owner: 'bot1', format: SwuGameFormat.TwinSuns, teams: [['bot1', 'bot3'], ['bot2', 'bot4']], undoMode: UndoMode.Free,
        players: ids.map((id) => getUserWithDefaultsSet({ id, username: id, settings: { optionSettings: { autoSingleTarget: false } } })),
        cardDataGetter, pushUpdate: () => undefined, scheduler: new NoopScheduler(),
    }, { router });
    game.setRandomSeed(`${seed}:game`);
    ids.forEach((id, i) => game.selectDeck(id, new Deck(decks[i], cardDataGetter)));
    await game.initialiseAsync();
    const random = seedrandom(`${seed}:bots`);
    const bots = ids.map((id) => new BotPlayer(game, id, createBotStrategy('rules'), random));

    // play until bot1 starts an action in round >= targetRound
    const step = () => {
        for (const bot of bots) {
            const c = bot.decide(); if (c) {
                bot.sendCommand(c.command); return bot;
            }
        } return null;
    };
    for (let i = 0; i < 20000 && !game.isEnded; i++) {
        const atStart = game.roundNumber >= targetRound && game.currentPhase === 'action' && game.actionPhaseActivePlayer?.id === 'bot1' && bots[0].getChoices().some((c) => c.kind === 'button' && String(c.command.args[0]).startsWith('claim'));
        if (atStart) {
            break;
        }
        if (!step()) {
            break;
        }
    }
    if (game.isEnded) {
        console.log('game ended before the target'); return;
    }

    const bot1 = bots[0];
    const stateOf = () => JSON.stringify(game.getState('bot1')).replace(/"(promptUuid|uuid)":"[^"]*"/g, '')
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'U');
    const before = stateOf();
    const rawBefore = game.getState('bot1');
    const choices = bot1.getChoices();
    const units = game.getPlayers().reduce((n, p) => n + p.getArenaUnits().length, 0);
    console.log(`round ${game.roundNumber}, ${units} units in play, bot1 has ${choices.length} top-level choices: ${choices.map((c) => c.label).join(', ')}`);

    let t = process.hrtime.bigint();
    const snapshotBytes = require('v8').serialize(game.state).length;
    console.log(`game.state serialized: ${(snapshotBytes / 1024).toFixed(0)} KB`);

    const rollback = () => game.rollbackToSnapshot('bot1', { type: SnapshotType.Action, playerId: 'bot1', actionOffset: 0 });
    // warm up
    t = process.hrtime.bigint(); const ok0 = rollback(); const rb0 = ms(t);
    console.log(`rollback alone: ${rb0.toFixed(1)} ms (ok=${ok0}), state identical after: ${stateOf() === before}`);
    const diff = (a, b, at = '') => {
        if (JSON.stringify(a) === JSON.stringify(b) || (/uuid$/i).test(at)) {
            return;
        }
        if (a && b && typeof a === 'object' && typeof b === 'object') {
            for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
                diff(a[k], b[k], `${at}.${k}`);
            }
            return;
        }
        console.log(`    DIFF ${at}: ${JSON.stringify(a)?.slice(0, 120)} -> ${JSON.stringify(b)?.slice(0, 120)}`);
    };
    diff(JSON.parse(JSON.stringify(rawBefore)), JSON.parse(JSON.stringify(game.getState('bot1'))));

    const times = [];
    const keyOf = (c) => `${c.kind}|${c.label}|${c.cardUuid ?? ''}`;
    for (const key of bot1.getChoices().map(keyOf)) {
        // the action window is rebuilt by each rollback, with a new prompt id: find the same choice again
        const choice = bot1.getChoices().find((c) => keyOf(c) === key);
        if (!choice) {
            console.log(`  ${key}: not offered after rollback`); continue;
        }
        t = process.hrtime.bigint();
        bot1.sendCommand(choice.command);
        let answers = 1;
        // play the action out: bot1 answers its own follow-up prompts until its action is over
        while (answers < 60) {
            const next = bot1.decide();
            const stillMine = game.actionPhaseActivePlayer?.id === 'bot1' && next;
            if (!stillMine) {
                break;
            }
            bot1.sendCommand(next.command); answers++;
        }
        const play = ms(t);
        t = process.hrtime.bigint();
        const ok = rollback();
        const rb = ms(t);
        const same = stateOf() === before;
        times.push(play + rb);
        console.log(`  ${choice.label.padEnd(30)} play ${play.toFixed(1)} ms (${answers} answers), rollback ${rb.toFixed(1)} ms, ok=${ok}, identical=${same}`);
    }
    const total = times.reduce((a, b) => a + b, 0);
    console.log(`all ${times.length} candidates: ${total.toFixed(0)} ms total, ${(total / times.length).toFixed(1)} ms each`);
})().catch((e) => {
    console.error(e); process.exitCode = 1;
});
