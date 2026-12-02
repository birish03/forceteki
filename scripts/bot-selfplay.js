// Plays whole games between bots (roadmap Track B), with random legal decks and no server or browsers, and reports
// every game that crashed, got stuck or never ended. Runs the built server (npm run build first).
//
//   node scripts/bot-selfplay.js [--games 20] [--players 4] [--seed base] [--max-answers 4000] [--json out.json]
//                                [--game-timeout 120] [--replay <seed>]
//
// Each game's seed is `<seed>-<n>`; the same seed replays the same game exactly (decks, shuffles and the bots' choices).
// Each game runs in its own process, so a game caught in an endless loop is stopped after --game-timeout seconds and
// reported as `hung` rather than stalling the run.
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
};

const games = Number(option('games', 20));
const playerCount = Number(option('players', 4));
const baseSeed = option('seed', `run${Date.now()}`);
const maxAnswers = Number(option('max-answers', 4000));
const jsonOut = option('json', null);
const onlySeed = option('replay', null);
const gameTimeoutSeconds = Number(option('game-timeout', 120));
// internal: play one game in this process and print its result as JSON (how each game's own process is run)
const playOneSeed = option('play-one', null);

const buildRoot = path.join(__dirname, '../build/server');
const { runSelfPlayGameAsync } = require(path.join(buildRoot, 'game/bots/SelfPlay'));
const { LocalFolderCardDataGetter } = require(path.join(buildRoot, 'utils/cardData/LocalFolderCardDataGetter'));
const { DeckValidator } = require(path.join(buildRoot, 'utils/deck/DeckValidator'));

// the engine logs every handled error; the report below already lists them
process.env.ENVIRONMENT = process.env.ENVIRONMENT ?? 'development';

/** Plays one game in a process of its own, which is stopped if it runs past the time limit */
function playInOwnProcess(seed) {
    const { spawnSync } = require('child_process');
    const child = spawnSync(process.execPath, [__filename, '--play-one', seed, '--players', String(playerCount), '--max-answers', String(maxAnswers)], {
        encoding: 'utf8',
        timeout: gameTimeoutSeconds * 1000,
        maxBuffer: 64 * 1024 * 1024,
    });
    const line = (child.stdout ?? '').split('\n').find((output) => output.startsWith('RESULT '));
    if (line) {
        return JSON.parse(line.slice('RESULT '.length));
    }
    const hung = child.error?.code === 'ETIMEDOUT' || child.signal === 'SIGTERM';
    return {
        seed,
        outcome: hung ? 'hung' : 'crashed',
        answers: 0,
        rounds: 0,
        winners: [],
        decks: [],
        errors: [{ message: hung ? `no result after ${gameTimeoutSeconds}s: an endless loop?` : `the game's process failed: ${(child.stderr ?? '').split('\n').filter((l) => l.trim())
            .slice(-3)
            .join(' / ')}`, answerIndex: 0, recentAnswers: [] }],
    };
}

(async () => {
    if (playOneSeed) {
        const cardDataGetter = await LocalFolderCardDataGetter.createAsync(path.join(__dirname, '../test/json'), false);
        const deckValidator = await DeckValidator.createAsync(cardDataGetter);
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed: playOneSeed, playerCount, maxAnswers });
        process.stdout.write(`RESULT ${JSON.stringify(result)}\n`);
        return;
    }

    const seeds = onlySeed ? [onlySeed] : Array.from({ length: games }, (_, index) => `${baseSeed}-${index + 1}`);
    const results = [];
    const started = Date.now();
    for (const seed of seeds) {
        const gameStarted = Date.now();
        const result = playInOwnProcess(seed);
        results.push(result);
        const winners = result.winners.length ? ` winners: ${result.winners.join(', ')}` : '';
        console.log(`${seed}: ${result.outcome} after ${result.answers} answers, round ${result.rounds}${winners}, ${result.errors.length} error(s), ${((Date.now() - gameStarted) / 1000).toFixed(1)}s`);
        for (const error of result.errors) {
            console.log(`    ${error.severity ?? 'error'}: ${error.message.split('\n')[0]}`);
        }
    }

    const byOutcome = {};
    for (const result of results) {
        byOutcome[result.outcome] = (byOutcome[result.outcome] ?? 0) + 1;
    }
    const withErrors = results.filter((result) => result.errors.length > 0).length;
    console.log(`\n${results.length} games in ${((Date.now() - started) / 1000).toFixed(0)}s: ${JSON.stringify(byOutcome)}, ${withErrors} with errors`);

    if (jsonOut) {
        fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2));
        console.log(`details: ${jsonOut}`);
    }
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
