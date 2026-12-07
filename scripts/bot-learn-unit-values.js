// Learns what units are worth beyond their stats, from self-play (roadmap Track B): the Hard bot's board score values a
// unit in play by its power, HP and a few keywords (unitValue), never by what its text does. This finds, for each unit
// that came into play often enough, how much more or less than that it was worth to the player who had it.
//
//   node scripts/bot-selfplay.js --players 4 --games 1500 --strategies rules --decks bot --round-ends --json games.json
//   node scripts/bot-learn-unit-values.js --from games.json[,more.json] [--min-seen 40] [--write [--force]]
//
// Every player at the end of every action phase of a free-for-all game is one sample. What it predicts is how the
// player's game ended: their base HP at the end less the mean of everyone else's (0 HP once defeated). From how they
// stood then, measured against the others' mean: their base HP, their units' value by their stats, their hand and
// resources, their deck, and how many of each unit they had in play. It is a linear model fitted by ridge regression:
// a unit's own term is pulled towards 0, so a unit seen rarely, or that made no clear difference, is left as its stats
// say. A unit's learned value is its term in units of the stats' term, in the same points as unitValue.
//
// It checks itself two ways. On a fifth of the games it doesn't fit: how much better the units' terms predict those,
// which also picks how hard to pull towards 0. And on two halves of the games, fitted apart: whether they agree on
// the units' values, which they don't when the values are mostly noise. --write writes the values to
// server/game/bots/strategies/LearnedUnitValues.ts, which the board score reads (weighed by its learnedUnitValue), only
// if the halves agree well enough (--force writes them anyway).
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
};

const fromFiles = String(option('from', '')).split(',')
    .filter((file) => file);
if (fromFiles.length === 0) {
    console.error('--from <self-play json>[,<more>] is required: self-play results recorded with --round-ends');
    process.exit(1);
}
const minSeen = Number(option('min-seen', 40));
const write = args.includes('--write');
const force = args.includes('--force');
const outFile = path.join(__dirname, '../server/game/bots/strategies/LearnedUnitValues.ts');

/** A learned value is kept only if it is at least this far from 0, in points */
const SMALLEST_VALUE = 0.25;

/** How well the values learned from two halves of the games must agree (their correlation) for --write */
const LEAST_AGREEMENT = 0.6;

// ---------------------------------------------------------------- the samples

/** The deck a player played, from self-play's `bot1: <leaders> / <base>` */
const deckOf = (description) => description.slice(description.indexOf(':') + 1).trim();

const samples = [];
let gameCount = 0;
for (const file of fromFiles) {
    const run = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (run.teams) {
        throw new Error(`${file} is of 2v2 games: free for all only`);
    }
    for (const game of run.results) {
        if (game.outcome !== 'ended' || !game.roundEnds || game.finalBases.length < 3) {
            continue;
        }
        gameCount++;
        const finalHp = game.finalBases.map((base) => base.hp);
        const decks = game.decks.map(deckOf);
        for (const roundEnd of game.roundEnds) {
            roundEnd.players.forEach((board, seat) => {
                const others = roundEnd.players.filter((_, other) => other !== seat);
                const otherMean = (read) => others.reduce((total, other) => total + read(other), 0) / others.length;
                const statsValue = (player) => player.units.reduce((total, unit) => total + unit.value, 0);
                const counts = new Map();
                const count = (player, weight) => {
                    for (const unit of player.units) {
                        counts.set(unit.name, (counts.get(unit.name) ?? 0) + weight);
                    }
                };
                count(board, 1);
                for (const other of others) {
                    count(other, -1 / others.length);
                }
                const deckCounts = new Map([[decks[seat], 1]]);
                others.forEach((_, index) => {
                    const deck = decks[index >= seat ? index + 1 : index];
                    deckCounts.set(deck, (deckCounts.get(deck) ?? 0) - 1 / others.length);
                });
                samples.push({
                    game: gameCount,
                    target: finalHp[seat] - finalHp.filter((_, other) => other !== seat).reduce((total, hp) => total + hp, 0) / others.length,
                    base: {
                        baseHp: board.baseHp - otherMean((player) => player.baseHp),
                        stats: statsValue(board) - otherMean(statsValue),
                        handSize: board.handSize - otherMean((player) => player.handSize),
                        resources: board.resources - otherMean((player) => player.resources),
                    },
                    decks: deckCounts,
                    units: counts,
                    ownUnits: board.units.map((unit) => unit.name),
                });
            });
        }
    }
}
if (samples.length === 0) {
    console.error('No free-for-all game that ended with --round-ends in the results');
    process.exit(1);
}

// ---------------------------------------------------------------- the features

const baseFeatures = ['baseHp', 'stats', 'handSize', 'resources'];
const deckNames = [...new Set(samples.flatMap((sample) => [...sample.decks.keys()]))].sort();

/** How many samples had each unit in play on their own side */
const seen = new Map();
for (const sample of samples) {
    for (const name of new Set(sample.ownUnits)) {
        seen.set(name, (seen.get(name) ?? 0) + 1);
    }
}
const unitNames = [...seen.keys()].filter((name) => seen.get(name) >= minSeen)
    .sort();

// one column a feature: the intercept, the base features, the decks (all but one), then a column a unit
const columns = ['intercept', ...baseFeatures, ...deckNames.slice(1).map((deck) => `deck ${deck}`), ...unitNames.map((name) => `unit ${name}`)];
const firstUnitColumn = columns.length - unitNames.length;
const unitColumn = new Map(unitNames.map((name, index) => [name, firstUnitColumn + index]));
const deckColumn = new Map(deckNames.slice(1).map((deck, index) => [deck, 1 + baseFeatures.length + index]));

/** A sample's features as [column, value] pairs, leaving out the zeros */
function featuresOf(sample) {
    const features = [[0, 1]];
    baseFeatures.forEach((feature, index) => features.push([1 + index, sample.base[feature]]));
    for (const [deck, value] of sample.decks) {
        if (deckColumn.has(deck) && value !== 0) {
            features.push([deckColumn.get(deck), value]);
        }
    }
    for (const [name, value] of sample.units) {
        if (unitColumn.has(name) && value !== 0) {
            features.push([unitColumn.get(name), value]);
        }
    }
    return features;
}

// ---------------------------------------------------------------- ridge regression

/** Fits the samples: ridge, pulling the units' terms towards 0 by `lambda` (and nothing else) */
function fit(trainingSamples, lambda, withUnits) {
    const size = withUnits ? columns.length : firstUnitColumn;
    const matrix = Array.from({ length: size }, () => new Float64Array(size));
    const vector = new Float64Array(size);
    for (const sample of trainingSamples) {
        const features = featuresOf(sample).filter(([column]) => column < size);
        for (const [i, x] of features) {
            vector[i] += x * sample.target;
            for (const [j, y] of features) {
                matrix[i][j] += x * y;
            }
        }
    }
    for (let column = 0; column < size; column++) {
        matrix[column][column] += column >= firstUnitColumn ? lambda : 1e-6;
    }
    return solve(matrix, vector);
}

/** Solves `matrix · x = vector` for a symmetric positive definite matrix (Cholesky) */
function solve(matrix, vector) {
    const size = vector.length;
    const lower = Array.from({ length: size }, () => new Float64Array(size));
    for (let i = 0; i < size; i++) {
        for (let j = 0; j <= i; j++) {
            let sum = matrix[i][j];
            for (let k = 0; k < j; k++) {
                sum -= lower[i][k] * lower[j][k];
            }
            lower[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / lower[j][j];
        }
    }
    const forward = new Float64Array(size);
    for (let i = 0; i < size; i++) {
        let sum = vector[i];
        for (let k = 0; k < i; k++) {
            sum -= lower[i][k] * forward[k];
        }
        forward[i] = sum / lower[i][i];
    }
    const solution = new Float64Array(size);
    for (let i = size - 1; i >= 0; i--) {
        let sum = forward[i];
        for (let k = i + 1; k < size; k++) {
            sum -= lower[k][i] * solution[k];
        }
        solution[i] = sum / lower[i][i];
    }
    return solution;
}

/** The correlation of two lists of numbers */
function correlation(a, b) {
    const mean = (values) => values.reduce((total, value) => total + value, 0) / values.length;
    const meanA = mean(a);
    const meanB = mean(b);
    let covariance = 0;
    let varianceA = 0;
    let varianceB = 0;
    a.forEach((x, index) => {
        covariance += (x - meanA) * (b[index] - meanB);
        varianceA += (x - meanA) ** 2;
        varianceB += (b[index] - meanB) ** 2;
    });
    return covariance / Math.sqrt(varianceA * varianceB);
}

/** The share of the targets' variance a fit explains, on these samples */
function explained(coefficients, testSamples) {
    const mean = testSamples.reduce((total, sample) => total + sample.target, 0) / testSamples.length;
    let residual = 0;
    let variance = 0;
    for (const sample of testSamples) {
        const predicted = featuresOf(sample).reduce((total, [column, x]) => total + (column < coefficients.length ? coefficients[column] * x : 0), 0);
        residual += (sample.target - predicted) ** 2;
        variance += (sample.target - mean) ** 2;
    }
    return 1 - residual / variance;
}

// ---------------------------------------------------------------- fit, check, report

const heldOut = (sample) => sample.game % 5 === 0;
const training = samples.filter((sample) => !heldOut(sample));
const test = samples.filter(heldOut);

const withoutUnits = explained(fit(training, 0, false), test);
const lambdas = [3, 10, 30, 100, 300, 1000];
const checks = lambdas.map((lambda) => ({ lambda, explained: explained(fit(training, lambda, true), test) }));
const best = checks.reduce((top, check) => (check.explained > top.explained ? check : top));

console.log(`${samples.length} samples from ${gameCount} games; ${unitNames.length} units seen at least ${minSeen} times (of ${seen.size})`);
console.log(`Held-out games' outcome explained: ${(withoutUnits * 100).toFixed(2)}% without the units' terms; with them:`);
for (const check of checks) {
    console.log(`    pulled by ${check.lambda}: ${(check.explained * 100).toFixed(2)}%${check === best ? ' <- best' : ''}`);
}

// the units' values from the odd games and from the even games, each fitted on its own
const unitTerms = (fitted) => unitNames.map((name) => fitted[unitColumn.get(name)]);
const agreement = unitNames.length > 1
    ? correlation(unitTerms(fit(samples.filter((sample) => sample.game % 2 === 1), best.lambda, true)), unitTerms(fit(samples.filter((sample) => sample.game % 2 === 0), best.lambda, true)))
    : 0;
console.log(`Two halves of the games, fitted apart, agree on the units' values by ${agreement.toFixed(2)} (correlation; ${LEAST_AGREEMENT} needed to write them)`);

const coefficients = fit(samples, best.lambda, true);
const statsTerm = coefficients[columns.indexOf('stats')];
console.log(`Terms: ${baseFeatures.map((feature) => `${feature} ${coefficients[columns.indexOf(feature)].toFixed(3)}`).join(', ')}`);
console.log(`Decks against ${deckNames[0]}: ${deckNames.slice(1).map((deck) => `${deck} ${coefficients[deckColumn.get(deck)].toFixed(2)}`)
    .join(', ')}`);
if (!(statsTerm > 0)) {
    console.error('The units\' stats don\'t predict the outcome here: nothing to measure the units against');
    process.exit(1);
}

const learned = unitNames
    .map((name) => ({ name, value: Math.round((coefficients[unitColumn.get(name)] / statsTerm) * 10) / 10, seen: seen.get(name) }))
    .filter((entry) => Math.abs(entry.value) >= SMALLEST_VALUE)
    .sort((a, b) => b.value - a.value);
const describe = (entry) => `${entry.name} ${entry.value > 0 ? '+' : ''}${entry.value} (${entry.seen})`;
console.log(`${learned.length} units worth something other than their stats, in unitValue points (times seen):`);
console.log(`    most: ${learned.slice(0, 15).map(describe)
    .join(', ')}`);
console.log(`    least: ${learned.slice(-15).reverse()
    .map(describe)
    .join(', ')}`);

if (write && agreement < LEAST_AGREEMENT && !force) {
    console.error(`Not written: the two halves agree by ${agreement.toFixed(2)}, so these values are mostly noise. More games would help, or --force`);
    process.exit(1);
}
if (write) {
    const lines = learned.slice().sort((a, b) => a.name.localeCompare(b.name))
        .map((entry) => `    '${entry.name}': ${entry.value},`);
    fs.writeFileSync(outFile, [
        '// Generated by scripts/bot-learn-unit-values.js: do not edit by hand, run it again.',
        `// ${samples.length} samples from ${gameCount} self-play games (${fromFiles.map((file) => path.basename(file)).join(', ')}); held-out games' outcome`,
        `// explained ${(withoutUnits * 100).toFixed(1)}% without these values, ${(best.explained * 100).toFixed(1)}% with them; two halves of the games`,
        `// agree on them by ${agreement.toFixed(2)}.`,
        '',
        '/** What each unit in play is worth beyond its stats (unitValue), in the same points, by internal name: learned from self-play */',
        'export const LEARNED_UNIT_VALUES: Readonly<Record<string, number>> = {',
        ...lines,
        '};',
        '',
    ].join('\n'));
    console.log(`written: ${outFile}`);
}
