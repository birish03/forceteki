/** What the two specs beside this file share: the list of cards, players that answer by a strategy, and the report. */
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const { BotPlayer } = require(path.join(root, 'build/server/game/bots/BotPlayer'));

/** The run's settings, from `run.js` */
const settings = JSON.parse(process.env.EVERY_CARD);

/** Appends one line to the report of this worker */
function report(line) {
    fs.appendFileSync(settings.out, `${JSON.stringify(line)}\n`);
}

function walk(folder) {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
        (entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]));
}

/** Units that can't start the game on the board: they would leave it, or defeat others, before the first action */
const notOnBoard = new Set(['clone-of-the-zillo-beast#emperors-experiment', 'supreme-leader-snoke#shadow-ruler', 'clone']);

/** Every card with an ability of its own, by name. Nabat Village changes the start of the game, which these boards skip. */
function implementedCards() {
    const names = new Set(walk(path.join(root, 'server/game/cards'))
        .filter((file) => file.endsWith('.ts'))
        .map((file) => fs.readFileSync(file, 'utf8').match(/internalName: '([^']+)'/)?.[1]));
    const cardFolder = path.join(root, 'test/json/Card');
    return fs.readdirSync(cardFolder)
        .map((file) => [JSON.parse(fs.readFileSync(path.join(cardFolder, file), 'utf8'))].flat()[0])
        .filter((card) => names.has(card.internalName) && card.internalName !== 'nabat-village' && !card.types.includes('token'))
        .sort((a, b) => a.internalName.localeCompare(b.internalName));
}

/** This worker's part of a list, or only the cards asked for */
function partOf(list, nameOf) {
    return list.filter((one, index) => (settings.only ? settings.only.includes(nameOf(one)) : index % settings.workers === settings.worker));
}

/**
 * Plays on until nobody has anything to answer, `maxAnswers` is reached, or `isOver` says so. After every few answers each
 * player's view of the game is built, as the server does.
 */
function play(context, strategies, random, { maxAnswers, recent, viewEvery, isOver = () => false }) {
    const game = context.game;
    const bots = strategies.map(({ wrapper, choose }) => new BotPlayer(game, wrapper.player.id, { name: 'every-card', choose }, random));
    let answers = 0;
    let idle = 0;
    while (answers < maxAnswers && !game.finishedAt && !game.winnerNames?.length && idle < 2) {
        let acted = false;
        for (const [index, bot] of bots.entries()) {
            if (isOver(bot.player, index)) {
                return;
            }
            const choice = bot.decide();
            if (!choice) {
                continue;
            }
            acted = true;
            answers++;
            recent.push(`${bot.player.name}: [${String(bot.player.currentPrompt().menuTitle).slice(0, 70)}] ${choice.label}`);
            bot.sendCommand(choice.command);
            if (answers % viewEvery === 0) {
                for (const { wrapper } of strategies) {
                    game.getState(wrapper.player.id);
                }
            }
        }
        idle = acted ? 0 : idle + 1;
    }
}

/** Reports something that was thrown: the message, where in the engine, and the last answers before it */
function reportError(name, scenario, error, recent) {
    const frames = String(error?.stack ?? error).split('\n')
        .filter((line) => (/server[\\/]game/).test(line))
        .slice(0, 7)
        .map((line) => line.trim().replace(/.*server[\\/]game[\\/]/, '')
            .replace(/\)$/, ''));
    report({ kind: 'error', card: name, scenario, message: String(error?.message ?? error).split('\n')[0].slice(0, 300), frames, recent: recent.slice(-4) });
}

function pickRandom(list, random) {
    return list[Math.floor(random() * list.length)];
}

const isActionPrompt = (player) => (/^Choose an action/).test(String(player.currentPrompt().menuTitle ?? ''));

module.exports = { settings, report, reportError, implementedCards, partOf, notOnBoard, play, pickRandom, isActionPrompt };
