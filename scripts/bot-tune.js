// Tunes the Hard bot's board score weights by self-play (roadmap Track B): one weight at a time, Hard as it is plays
// against Hard with that weight raised and Hard with it lowered, at the same free-for-all table (the other seats, if any,
// are Normal), every deal once per seat. A change is kept when it wins clearly more often than the weights it would
// replace. Runs the built server (npm run build first) through bot-selfplay.js.
//
//   node scripts/bot-tune.js --out tune.json [--players 4] [--deals 12] [--rounds 12] [--seed tune]
//                            [--weights readyAttack,handCard,...] [--step 1.5] [--margin 0.04]
//                            [--hard '{"maxTries":15,"maxThinkMs":1000}'] [--parallel 3] [--game-timeout 900]
//
// --out keeps the run: the weights it has reached and every round's result, written after each round. Running again
// with the same --out goes on from there (the other options are taken from the command line each time).
//
// Each round tries one weight, the next in --weights (default: every weight of the board score but gameOver, and
// learnedUnitValue while no unit values have been learned), raised
// and lowered by --step (a weight at 0 is tried at 0.5 instead). A round plays --deals deals, each once per seat
// (deals × players games), with its own seed, so no two rounds play the same deals. Each deal seats the versions in
// another order round the table (bot-selfplay.js), so keep --deals a multiple of 6 (with 3 players, of 2): sitting
// right after a Hard bot costs wins, and before that change the weights as they were always sat after the Normal, the
// seat where an identical Hard won 11 to 13 points (±9) more (TRACK-B-BOTS.md, "Who sits after whom"). The winner of a round is
// the version with the best win share; it replaces the current weights only if it beats them by --margin, and by at
// least twice the gain's standard error over the round's deals: with 200 games a round the gain of a version no better
// than the current weights spreads about ±5 points, so a margin alone would let chance change a weight about one round in
// five. After a pass through every weight without a change, the step gets smaller.
//
// --hard is the thinking budget of every Hard seat, smaller than a lobby's by default so that a round doesn't take
// all day; the weights found are meant for any budget. Results are noisy: a few hundred games a weight is the least
// that shows a real difference, so a run worth trusting takes hours. Each round's games are in --out's folder, by round.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
};

const outFile = option('out', null);
if (!outFile) {
    console.error('--out <file.json> is required: it keeps the run\'s weights and results');
    process.exit(1);
}
const playerCount = Number(option('players', 4));
const deals = Number(option('deals', 12));
const rounds = Number(option('rounds', 12));
const baseSeed = option('seed', 'tune');
const margin = Number(option('margin', 0.04));
const parallel = Number(option('parallel', 3));
const gameTimeout = Number(option('game-timeout', 900));
const hardBudget = JSON.parse(option('hard', '{"maxTries":15,"maxThinkMs":1000}'));
const firstStep = Number(option('step', 1.5));

const buildRoot = path.join(__dirname, '../build/server');
const { DEFAULT_BOARD_SCORE_WEIGHTS } = require(path.join(buildRoot, 'game/bots/strategies/BoardScore'));
const { LEARNED_UNIT_VALUES } = require(path.join(buildRoot, 'game/bots/strategies/LearnedUnitValues'));

/** Weights not worth a round: the game's outcome, and the learned unit values' while there are none */
const untunable = new Set(['gameOver', ...(Object.keys(LEARNED_UNIT_VALUES).length === 0 ? ['learnedUnitValue'] : [])]);

const tunable = String(option('weights', Object.keys(DEFAULT_BOARD_SCORE_WEIGHTS).filter((name) => !untunable.has(name))
    .join(',')))
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name);
for (const name of tunable) {
    if (!(name in DEFAULT_BOARD_SCORE_WEIGHTS)) {
        throw new Error(`'${name}' is not a weight of the board score: ${Object.keys(DEFAULT_BOARD_SCORE_WEIGHTS).join(', ')}`);
    }
}
if (playerCount < 3) {
    throw new Error('--players is 3 or 4: the three versions of Hard each take a seat');
}

/** The run so far: kept in --out */
function loadRun() {
    if (fs.existsSync(outFile)) {
        return JSON.parse(fs.readFileSync(outFile, 'utf8'));
    }
    return { weights: { ...DEFAULT_BOARD_SCORE_WEIGHTS }, step: firstStep, unchangedInARow: 0, rounds: [] };
}

function saveRun(run) {
    fs.writeFileSync(outFile, JSON.stringify(run, null, 2));
}

/** The weight raised and lowered by the step: a weight at 0 is tried at 0.5 only */
function candidates(value, step) {
    if (value === 0) {
        return { up: 0.5, down: null };
    }
    const round = (number) => Math.round(number * 1000) / 1000;
    return { up: round(value * step), down: round(value / step) };
}

/**
 * How much more often `name` won than `other` over a round's games, with its standard error: each deal is played once
 * per seat, so the gain is taken deal by deal (each version's share of the deal's wins) and averaged over the deals
 */
function gainOver(results, name, other) {
    const byDeal = new Map();
    for (const game of results.results) {
        if (game.outcome !== 'ended') {
            continue;
        }
        const deal = byDeal.get(game.seed) ?? { gain: 0, games: 0 };
        game.strategies.forEach((strategy, seat) => {
            const share = game.winners.includes(`bot${seat + 1}`) ? 1 / game.winners.length : 0;
            deal.gain += strategy === name ? share : strategy === other ? -share : 0;
        });
        deal.games++;
        byDeal.set(game.seed, deal);
    }
    const gains = [...byDeal.values()].map((deal) => deal.gain / deal.games);
    if (gains.length < 2) {
        return { gain: 0, standardError: Infinity };
    }
    const mean = gains.reduce((total, gain) => total + gain, 0) / gains.length;
    const variance = gains.reduce((total, gain) => total + (gain - mean) ** 2, 0) / (gains.length - 1);
    return { gain: mean, standardError: Math.sqrt(variance / gains.length) };
}

/** Plays a round's games with bot-selfplay.js; resolves with its JSON results */
function playRoundAsync(roundNumber, variants, lineup) {
    const roundDir = path.join(path.dirname(path.resolve(outFile)), `${path.basename(outFile, '.json')}-rounds`);
    fs.mkdirSync(roundDir, { recursive: true });
    const variantsFile = path.join(roundDir, `round-${roundNumber}-variants.json`);
    const jsonFile = path.join(roundDir, `round-${roundNumber}.json`);
    const logFile = path.join(roundDir, `round-${roundNumber}.log`);
    fs.writeFileSync(variantsFile, JSON.stringify(variants, null, 2));

    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [
            path.join(__dirname, 'bot-selfplay.js'),
            '--players', String(playerCount),
            '--games', String(deals * playerCount),
            '--strategies', lineup.join(','),
            '--decks', 'bot',
            '--seed', `${baseSeed}-r${roundNumber}`,
            '--parallel', String(parallel),
            '--game-timeout', String(gameTimeout),
            '--variants', variantsFile,
            '--json', jsonFile,
        ]);
        const log = fs.createWriteStream(logFile);
        child.stdout.pipe(log);
        child.stderr.pipe(log);
        child.on('close', (code) => {
            if (code !== 0 || !fs.existsSync(jsonFile)) {
                reject(new Error(`round ${roundNumber}'s games failed (exit ${code}): see ${logFile}`));
                return;
            }
            resolve(JSON.parse(fs.readFileSync(jsonFile, 'utf8')));
        });
    });
}

(async () => {
    const run = loadRun();
    for (let played = 0; played < rounds; played++) {
        const roundNumber = run.rounds.length + 1;
        const weight = tunable[(roundNumber - 1) % tunable.length];
        const current = run.weights[weight];
        const { up, down } = candidates(current, run.step);

        const hard = (weights) => ({ strategy: 'hard', ...hardBudget, weights });
        const variants = { current: hard(run.weights), up: hard({ ...run.weights, [weight]: up }) };
        if (down !== null) {
            variants.down = hard({ ...run.weights, [weight]: down });
        }
        const lineup = [...Object.keys(variants)];
        while (lineup.length < playerCount) {
            lineup.push('rules');
        }

        const started = Date.now();
        console.log(`Round ${roundNumber}: ${weight} ${current} against ${up}${down !== null ? ` and ${down}` : ''} (${deals * playerCount} games)`);
        const results = await playRoundAsync(roundNumber, variants, lineup);

        const rateOf = (name) => results.strategies.find((entry) => entry.strategy === name)?.rate ?? 0;
        const standingOf = (name) => results.standings.find((entry) => entry.strategy === name)?.mean ?? null;
        const values = { current, up, ...(down !== null ? { down } : {}) };
        const outcome = Object.keys(values).map((name) => ({ name, value: values[name], rate: rateOf(name), standing: standingOf(name) }));
        const best = [...outcome].sort((a, b) => b.rate - a.rate)[0];
        const { gain, standardError } = best.name === 'current' ? { gain: 0, standardError: 0 } : gainOver(results, best.name, 'current');
        const changed = best.name !== 'current' && gain >= margin && gain >= 2 * standardError;
        if (changed) {
            run.weights[weight] = best.value;
            run.unchangedInARow = 0;
        } else {
            run.unchangedInARow++;
            if (run.unchangedInARow >= tunable.length) {
                // a whole pass without a change: look closer
                run.step = Math.round(Math.sqrt(run.step) * 1000) / 1000;
                run.unchangedInARow = 0;
            }
        }
        run.rounds.push({
            round: roundNumber, weight, outcome, changed, step: run.step, games: results.results.length,
            ...(best.name !== 'current' ? { bestGain: gain, bestGainStandardError: standardError } : {}),
            seatingOrders: results.orders?.length ?? 1,
            seconds: Math.round((Date.now() - started) / 1000),
        });
        saveRun(run);

        const describe = (entry) => `${entry.name} ${entry.value}: ${(entry.rate * 100).toFixed(1)}%${entry.standing !== null ? ` (standing ${entry.standing.toFixed(1)})` : ''}`;
        const gainText = best.name !== 'current' ? ` (${best.name} ${gain >= 0 ? '+' : ''}${(gain * 100).toFixed(1)} ±${(2 * standardError * 100).toFixed(1)})` : '';
        console.log(`    ${outcome.map(describe).join(', ')}${gainText}${changed ? ` -> ${weight} = ${best.value}` : ' -> no change'}`);
    }
    console.log(`Weights: ${JSON.stringify(run.weights)}`);
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
