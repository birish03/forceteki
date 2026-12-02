// Plays whole games between bots (roadmap Track B), with random legal decks and no server or browsers, and reports
// every game that crashed, got stuck or never ended. Runs the built server (npm run build first).
//
//   node scripts/bot-selfplay.js [--games 20] [--players 4] [--seed base] [--max-answers 4000] [--json out.json]
//
// Each game's seed is `<seed>-<n>`; the same seed replays the same game exactly (decks, shuffles and the bots' choices).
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

const buildRoot = path.join(__dirname, '../build/server');
const { runSelfPlayGameAsync } = require(path.join(buildRoot, 'game/bots/SelfPlay'));
const { LocalFolderCardDataGetter } = require(path.join(buildRoot, 'utils/cardData/LocalFolderCardDataGetter'));
const { DeckValidator } = require(path.join(buildRoot, 'utils/deck/DeckValidator'));

// the engine logs every handled error; the report below already lists them
process.env.ENVIRONMENT = process.env.ENVIRONMENT ?? 'development';

(async () => {
    const cardDataGetter = await LocalFolderCardDataGetter.createAsync(path.join(__dirname, '../test/json'), false);
    const deckValidator = await DeckValidator.createAsync(cardDataGetter);

    const seeds = onlySeed ? [onlySeed] : Array.from({ length: games }, (_, index) => `${baseSeed}-${index + 1}`);
    const results = [];
    const started = Date.now();
    for (const seed of seeds) {
        const gameStarted = Date.now();
        const result = await runSelfPlayGameAsync({ cardDataGetter, deckValidator, seed, playerCount, maxAnswers });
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
