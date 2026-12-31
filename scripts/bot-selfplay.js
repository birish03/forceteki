// Plays whole games between bots (roadmap Track B), with random legal decks and no server or browsers, and reports
// every game that crashed, got stuck or never ended, and how each strategy did. Runs the built server (npm run build first).
//
//   node scripts/bot-selfplay.js [--games 20] [--players 4] [--teams] [--seed base] [--max-answers 4000]
//                                [--json out.json] [--game-timeout 120] [--parallel 1] [--strategies random]
//                                [--no-rotate] [--fixed-order] [--replay <seed>]
//                                [--decks random|bot|lists|fitted|sealed|draft] [--set hmw]
//                                [--variants variants.json] [--logs <dir>] [--round-ends]
//
// --teams plays 2v2 Twin Suns (4 players): bot1 and bot3 against bot2 and bot4.
//
// --decks bot gives each bot the deck it would get in a lobby (a ready-made deck, or one built around its leaders), to
// judge how well the bots play; the default, random, brings the most different cards into play, to find crashes.
// --decks lists gives each seat one of the precons and the group's own decks (PlayerDecks.ts), and --decks fitted a deck
// built around random leaders: decks the bots were not tuned for (B6).
//
// --decks sealed and --decks draft play Limited, 1v1 (--players 2 is the default then): each game's bots open Sealed
// pools, or draft at a table of eight, from the boosters of --set, and build their own decks.
//
// Each game's seed is `<seed>-<n>`; the same seed and strategies replay the same game exactly (decks, shuffles and the
// bots' choices). Each game runs in its own process, so a game caught in an endless loop is stopped after
// --game-timeout seconds and reported as `hung` rather than stalling the run (by default 120, or 1800 with a Hard bot
// at the table: Hard thinks up to its 40 tries an action, so its games take minutes, more with many played at once).
// --parallel plays that many at once.
//
// --strategies gives each seat's strategy in seat order, e.g. `rules,random,random,random` (one name for every seat).
// With different strategies, each deal is played once per seat with the lineup rotated one seat each time, so every
// strategy plays every seat with the same decks: game n is deal ceil(n / players). --no-rotate keeps the lineup as given.
// Free for all, each deal also seats the strategies in another order round the table, going through every order (who
// sits after whom) in turn, the lineup as given first. Sitting right after a Hard bot costs a player wins, so with one
// order kept a strategy would be judged partly by its neighbours (TRACK-B-BOTS.md, "Who sits after whom"). For an even
// share, give a number of deals that is a multiple of the orders' count: 6 for four different strategies, 3 for
// `a,b,rules,rules`, 2 for three players. --fixed-order keeps the lineup's order, only rotated (as before, to replay
// an older run). 2v2 always keeps it: the order makes the teams.
// The summary gives each strategy's win rate (a shared win counts as a share) against a fair share of 1 / players. In
// 2v2 a seat wins when its team does, so the fair share is 1 / 2.
//
// The summary also gives how long each strategy takes to decide: the mean over all its answers, the mean over its
// action windows (where it chooses what to do next, and a lookahead bot thinks), and the slowest answer. Free for all,
// it also gives each strategy's mean standing at the end: its base HP left less the most any other player has left.
//
// --variants names strategies with settings of their own, to compare them: a JSON file of
// `{ "<name>": { "strategy": "hard", "maxTries": 40, "weights": { "handCard": 1 } } }`, whose names --strategies can
// then use beside the strategies' own (a Hard bot's settings are its IHardStrategyOptions).
//
// The strategy `diplomat` (Track L) asks a language model for its plans: LLM_BOT_ENDPOINT and LLM_BOT_MODEL say where it
// is, as for the server. The game waits for each plan, and games played at once share the model, so requests get 5 minutes
// unless LLM_BOT_TIMEOUT_MS says otherwise. Besides Hard's settings a variant may have:
// - "persona": k2so, ig88, l337, or "any" for one of them by the deal (the default);
// - "planning": "round" (before its first action of each round, the default), "action" (before every action) or
//   "never" (it asks no model, and plays as Hard but for its grudges);
// - "stanceWeights": how far the plan leans it (IStanceWeights).
// --json has each game's plans, and --logs writes them after the game's log.
//
// --logs writes each game's log to <dir>/<seed>-<strategies>.txt, to read what the bots did.
//
// --round-ends records every player's board at the end of each action phase in --json's results, to learn unit values
// from (scripts/bot-learn-unit-values.js).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
};

const games = Number(option('games', 20));
const limitedDecks = ['sealed', 'draft'];
const isLimited = limitedDecks.includes(option('decks', 'random'));
const limitedSet = option('set', 'hmw');
const playerCount = Number(option('players', isLimited ? 2 : 4));
const baseSeed = option('seed', `run${Date.now()}`);
const maxAnswers = Number(option('max-answers', 4000));
const jsonOut = option('json', null);
const onlySeed = option('replay', null);
const gameTimeoutOption = option('game-timeout', null);
const parallel = Math.max(1, Number(option('parallel', 1)));
const rotate = !args.includes('--no-rotate');
const fixedOrder = args.includes('--fixed-order');
const teams = args.includes('--teams');
const decks = option('decks', 'random');
const variantsFile = option('variants', null);
const logDir = option('logs', null);
const recordRoundEnds = args.includes('--round-ends');
// internal: play one game in this process and print its result as JSON (how each game's own process is run)
const playOneSeed = option('play-one', null);

const buildRoot = path.join(__dirname, '../build/server');
const { runSelfPlayGameAsync, SelfPlayDecks } = require(path.join(buildRoot, 'game/bots/SelfPlay'));
const { createBotStrategy, isBotStrategyName } = require(path.join(buildRoot, 'game/bots/strategies/BotStrategies'));
const { BotStrategyName } = require(path.join(buildRoot, 'game/bots/strategies/BotStrategyName'));
const { LocalFolderCardDataGetter } = require(path.join(buildRoot, 'utils/cardData/LocalFolderCardDataGetter'));
const { DeckValidator } = require(path.join(buildRoot, 'utils/deck/DeckValidator'));
const { LlmClient, buildLlmClientConfigFromEnvironment } = require(path.join(buildRoot, 'utils/llm/LlmClient'));
const { LimitedCardCatalogue, isLimitedSet } = require(path.join(buildRoot, 'limited/LimitedCards'));
const { buildLimitedBotDecksAsync } = require(path.join(buildRoot, 'limited/LimitedSelfPlay'));
const { SwuGameFormat } = require(path.join(buildRoot, 'game/core/Constants'));
const { RealHttpClient } = require(path.join(buildRoot, 'utils/RealHttpClient'));
const { RealScheduler } = require(path.join(buildRoot, 'utils/RealScheduler'));
const { allBotPersonas, getBotPersona, isBotPersonaName } = require(path.join(buildRoot, 'game/bots/llm/Personas'));
const { SelfPlayDiplomat, SelfPlayPlanning } = require(path.join(buildRoot, 'game/bots/llm/SelfPlayDiplomat'));

// the engine logs every handled error; the report below already lists them
process.env.ENVIRONMENT = process.env.ENVIRONMENT ?? 'development';

/** The strategies with settings of their own, by name (--variants) */
function loadVariants() {
    if (!variantsFile) {
        return {};
    }
    const variants = JSON.parse(fs.readFileSync(variantsFile, 'utf8'));
    for (const [name, variant] of Object.entries(variants)) {
        if (isBotStrategyName(name)) {
            throw new Error(`The variant '${name}' has the name of a strategy`);
        }
        if (!isBotStrategyName(variant.strategy)) {
            throw new Error(`The variant '${name}' has no strategy, or an unknown one: '${variant.strategy}'`);
        }
    }
    return variants;
}

const variants = loadVariants();

/** The strategy a name stands for: its own, or its variant's */
const strategyOf = (name) => variants[name]?.strategy ?? name;

/** The language model the Diplomats in this process ask, made when the first is */
let llmClient = null;
function getLlmClient() {
    if (!llmClient) {
        const config = buildLlmClientConfigFromEnvironment({ LLM_BOT_TIMEOUT_MS: '300000', ...process.env });
        if (!config) {
            throw new Error('A diplomat needs a model: set LLM_BOT_ENDPOINT and LLM_BOT_MODEL');
        }
        llmClient = new LlmClient(config, new RealHttpClient(), new RealScheduler());
    }
    return llmClient;
}

/** Where a Diplomat's plans come from, for one seat of the game with this seed */
function createStanceSource(name, gameSeed) {
    const { persona = 'any', planning = SelfPlayPlanning.Round } = variants[name] ?? {};
    if (persona !== 'any' && !isBotPersonaName(persona)) {
        throw new Error(`Unknown persona '${persona}'`);
    }
    if (!Object.values(SelfPlayPlanning).includes(planning)) {
        throw new Error(`"planning" is one of ${Object.values(SelfPlayPlanning).join(', ')}, not '${planning}'`);
    }
    // by the deal's number, so that a persona plays its deal from every seat; and another one only every few deals, as the
    // seating order changes with each: changing together, each persona would always have the same neighbours
    const deal = Math.max(Number(gameSeed.match(/(\d+)$/)?.[1] ?? 1), 1);
    const turn = Math.floor((deal - 1) / allBotPersonas.length);
    const chosen = persona === 'any' ? allBotPersonas[turn % allBotPersonas.length] : getBotPersona(persona);
    const client = planning === SelfPlayPlanning.Never ? null : getLlmClient();
    return new SelfPlayDiplomat(chosen, client, new RealScheduler(), planning);
}

/** How long a game may take before it's taken to be stuck in a loop: much longer with a Hard bot, which thinks */
function gameTimeoutSecondsFor(lineup) {
    if (gameTimeoutOption !== null) {
        return Number(gameTimeoutOption);
    }
    if (lineup.some((name) => strategyOf(name) === BotStrategyName.Diplomat)) {
        return 7200;
    }
    return lineup.some((name) => strategyOf(name) === BotStrategyName.Hard) ? 1800 : 120;
}

/** A new strategy for a seat, by a strategy's name or a variant's. A Diplomat's plans come from `stanceSource`. */
function createStrategy(name, stanceSource) {
    const { strategy, ...options } = variants[name] ?? { strategy: name };
    return createBotStrategy(strategy, options, stanceSource);
}

/** Each seat's strategy, in seat order */
function parseLineup() {
    const names = String(option('strategies', 'random')).split(',')
        .map((name) => name.trim())
        .filter((name) => name);
    for (const name of names) {
        if (!isBotStrategyName(name) && !variants[name]) {
            throw new Error(`Unknown strategy '${name}'`);
        }
    }
    if (names.length === 1) {
        return Array(playerCount).fill(names[0]);
    }
    if (names.length !== playerCount) {
        throw new Error(`--strategies names ${names.length} strategies for ${playerCount} players`);
    }
    return names;
}

/** The lineup moved `by` seats: the strategy in seat 1 goes to seat 1 + by */
function rotated(lineup, by) {
    return lineup.map((_, seat) => lineup[(seat - by + lineup.length * 2) % lineup.length]);
}

/**
 * Every order the lineup can sit in round the table, told apart by who sits after whom: the lineup arranged every way,
 * with arrangements that are only rotations of each other (or the same, from a strategy named twice) counted once. The
 * lineup as given comes first.
 */
function seatingOrders(lineup) {
    const orders = new Map();
    const arrange = (left, placed) => {
        if (left.length === 0) {
            // the same order round the table, whichever seat it starts from
            const key = placed.map((_, by) => rotated(placed, by).join(',')).sort()[0];
            if (!orders.has(key)) {
                orders.set(key, placed);
            }
            return;
        }
        left.forEach((name, index) => arrange([...left.slice(0, index), ...left.slice(index + 1)], [...placed, name]));
    };
    arrange(lineup, []);
    return [...orders.values()];
}

/** Plays one game in a process of its own, which is stopped if it runs past the time limit */
function playInOwnProcessAsync(seed, lineup) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [
            __filename, '--play-one', seed, '--players', String(playerCount), '--max-answers', String(maxAnswers), '--strategies', lineup.join(','), '--decks', decks, '--set', limitedSet,
            ...(teams ? ['--teams'] : []),
            ...(variantsFile ? ['--variants', variantsFile] : []),
            ...(logDir ? ['--logs', logDir] : []),
            ...(recordRoundEnds ? ['--round-ends'] : []),
        ]);
        let stdout = '';
        let stderr = '';
        let hung = false;
        child.stdout.on('data', (data) => {
            stdout += data;
        });
        child.stderr.on('data', (data) => {
            stderr = (stderr + data).slice(-20000);
        });
        const timeoutSeconds = gameTimeoutSecondsFor(lineup);
        const timer = setTimeout(() => {
            hung = true;
            child.kill('SIGKILL');
        }, timeoutSeconds * 1000);
        child.on('close', () => {
            clearTimeout(timer);
            const line = stdout.split('\n').find((output) => output.startsWith('RESULT '));
            if (line) {
                resolve(JSON.parse(line.slice('RESULT '.length)));
                return;
            }
            resolve({
                seed,
                outcome: hung ? 'hung' : 'crashed',
                answers: 0,
                rounds: 0,
                winners: [],
                strategies: lineup,
                decks: [],
                decisionTimes: [],
                firstPlayer: null,
                finalBases: [],
                plans: [],
                errors: [{ message: hung ? `no result after ${timeoutSeconds}s: an endless loop?` : `the game's process failed: ${stderr.split('\n').filter((l) => l.trim())
                    .slice(-3)
                    .join(' / ')}`, answerIndex: 0, recentAnswers: [] }],
            });
        });
    });
}

/**
 * Each strategy's seats, wins (a shared win counts as a share) and win rate, over the games that ended. In 2v2 a seat
 * wins whole when its team does, and half when both teams are out at once.
 */
function summariseStrategies(results) {
    const byStrategy = new Map();
    for (const result of results.filter((game) => game.outcome === 'ended')) {
        result.strategies.forEach((strategy, seat) => {
            const entry = byStrategy.get(strategy) ?? { strategy, seats: 0, wins: 0 };
            entry.seats++;
            if (result.winners.includes(`bot${seat + 1}`)) {
                entry.wins += teams ? (result.winners.length === playerCount ? 0.5 : 1) : 1 / result.winners.length;
            }
            byStrategy.set(strategy, entry);
        });
    }
    return [...byStrategy.values()].map((entry) => {
        const rate = entry.wins / entry.seats;
        // a 95% interval (normal approximation) for how often this strategy wins a seat
        const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / entry.seats);
        return { ...entry, rate, margin };
    });
}

/**
 * Wins (counted as in {@link summariseStrategies}) by seat, and by place in the first round's turn order (0 had the
 * initiative, 1 played next, ...), over the games that ended: whether a seat's advantage comes from going first.
 */
function summariseSeats(results) {
    const bySeat = Array.from({ length: playerCount }, () => ({ games: 0, wins: 0 }));
    const byTurnPlace = Array.from({ length: playerCount }, () => ({ games: 0, wins: 0 }));
    for (const result of results.filter((game) => game.outcome === 'ended')) {
        const first = result.firstPlayer ? Number(result.firstPlayer.replace('bot', '')) - 1 : null;
        for (let seat = 0; seat < playerCount; seat++) {
            let share = 0;
            if (result.winners.includes(`bot${seat + 1}`)) {
                share = teams ? (result.winners.length === playerCount ? 0.5 : 1) : 1 / result.winners.length;
            }
            bySeat[seat].games++;
            bySeat[seat].wins += share;
            if (first !== null) {
                const place = (seat - first + playerCount) % playerCount;
                byTurnPlace[place].games++;
                byTurnPlace[place].wins += share;
            }
        }
    }
    return { bySeat, byTurnPlace };
}

/**
 * Free for all: each strategy's mean standing at the end of the games that ended, its base HP left (0 once eliminated)
 * less the most HP any other player has left. Above 0 it finished ahead of everyone.
 */
function summariseStandings(results) {
    const byStrategy = new Map();
    for (const result of results.filter((game) => game.outcome === 'ended' && game.finalBases.length === playerCount)) {
        result.strategies.forEach((strategy, seat) => {
            const best = Math.max(...result.finalBases.filter((_, other) => other !== seat).map((base) => base.hp));
            const entry = byStrategy.get(strategy) ?? { strategy, seats: 0, total: 0, eliminated: 0 };
            entry.seats++;
            entry.total += result.finalBases[seat].hp - best;
            entry.eliminated += result.finalBases[seat].eliminated ? 1 : 0;
            byStrategy.set(strategy, entry);
        });
    }
    return [...byStrategy.values()].map((entry) => ({ ...entry, mean: entry.total / entry.seats }));
}

/** The Diplomats' plans in a game, as text */
function describePlans(plans) {
    return plans.flatMap(({ seat, persona, stats }) => [
        '',
        `${seat} (${persona}): ${stats.plans} plans, ${stats.failures.length} failed, ${(stats.planningMs / 1000).toFixed(1)}s`,
        ...stats.failures.map((failure) => `  failed: ${failure}`),
        ...stats.stances.map((stance) => `  round ${stance.roundNumber}, action ${stance.actionNumber}: ${stance.read} ${stance.players.map(([id, { stance: towards, why }]) => `[${id} ${towards}: ${why}]`).join(' ')}`),
    ]);
}

/** A stalled game's last answers, to show what went round in circles: none for a game that didn't stall */
function describeLastAnswers(lastAnswers) {
    return lastAnswers ? ['', 'The last answers before it stalled:', ...lastAnswers.map((answer) => `  ${answer}`)] : [];
}

/** Writes a game's log, headed by who played what and how it ended */
function writeGameLog(result, lineup, gameLog) {
    fs.mkdirSync(logDir, { recursive: true });
    const header = [
        `Self-play game ${result.seed}: ${lineup.map((name, seat) => `bot${seat + 1} ${name}`).join(', ')}${teams ? ' (2v2: bot1 and bot3 against bot2 and bot4)' : ''}`,
        `Decks: ${result.decks.join('; ')}`,
        `${result.outcome}, round ${result.rounds}. Winners: ${result.winners.join(', ') || 'none'}. Bases: ${result.finalBases.map((base, seat) => `bot${seat + 1} ${base.hp}/${base.maxHp}${base.eliminated ? ' (out)' : ''}`).join(', ')}`,
        '',
    ];
    fs.writeFileSync(path.join(logDir, `${result.seed}-${lineup.join('-')}.txt`), header.concat(gameLog, describeLastAnswers(result.lastAnswers), describePlans(result.plans)).join('\n') + '\n');
}

/** A stance with its maps and sets as arrays, which JSON can write */
function stanceAsJson(stance) {
    return Object.fromEntries(Object.entries(stance).map(([key, value]) => [key, value instanceof Map || value instanceof Set ? [...value] : value]));
}

/** Each strategy's decisions and the time they took, over every game (whether or not it ended) */
function summariseDecisionTimes(results) {
    const byStrategy = new Map();
    for (const result of results) {
        (result.decisionTimes ?? []).forEach((times, seat) => {
            const strategy = result.strategies[seat];
            const entry = byStrategy.get(strategy) ?? { strategy, decisions: 0, totalMs: 0, slowestMs: 0, slowestSeed: null, actionDecisions: 0, actionTotalMs: 0 };
            entry.decisions += times.decisions;
            entry.totalMs += times.totalMs;
            entry.actionDecisions += times.actionDecisions;
            entry.actionTotalMs += times.actionTotalMs;
            if (times.slowestMs > entry.slowestMs) {
                entry.slowestMs = times.slowestMs;
                entry.slowestSeed = result.seed;
            }
            byStrategy.set(strategy, entry);
        });
    }
    return [...byStrategy.values()].map((entry) => ({
        ...entry,
        meanMs: entry.decisions ? entry.totalMs / entry.decisions : 0,
        actionMeanMs: entry.actionDecisions ? entry.actionTotalMs / entry.actionDecisions : 0,
    }));
}

(async () => {
    const lineup = parseLineup();
    if (!isLimited && !Object.values(SelfPlayDecks).includes(decks)) {
        throw new Error(`--decks is one of ${[...Object.values(SelfPlayDecks), ...limitedDecks].join(', ')}, not '${decks}'`);
    }
    if (isLimited && (playerCount !== 2 || !isLimitedSet(limitedSet))) {
        throw new Error('--decks sealed and draft are for 2 players and a set sold in boosters');
    }

    if (playOneSeed) {
        const cardDataGetter = await LocalFolderCardDataGetter.createAsync(path.join(__dirname, '../test/json'), false);
        const deckValidator = await DeckValidator.createAsync(cardDataGetter);
        const stanceSources = lineup.map((name) => (strategyOf(name) === BotStrategyName.Diplomat ? createStanceSource(name, playOneSeed) : null));
        const result = await runSelfPlayGameAsync({
            cardDataGetter, deckValidator, seed: playOneSeed, playerCount, teams, maxAnswers,
            ...(isLimited
                ? { format: SwuGameFormat.Limited, decklists: await buildLimitedBotDecksAsync(new LimitedCardCatalogue(cardDataGetter, deckValidator), decks, limitedSet, playOneSeed) }
                : { decks }),
            strategies: lineup.map((name, seat) => createStrategy(name, stanceSources[seat])),
            keepGameLog: !!logDir,
            recordRoundEnds,
        });
        // a variant is reported by its own name, not its strategy's
        result.strategies = lineup;
        result.plans = stanceSources.flatMap((source, seat) => (source
            ? [{ seat: `bot${seat + 1}`, persona: source.persona.name, stats: { ...source.stats, stances: source.stats.stances.map(stanceAsJson) } }]
            : []));
        const { gameLog, ...reported } = result;
        if (logDir) {
            writeGameLog(result, lineup, gameLog);
        }
        process.stdout.write(`RESULT ${JSON.stringify(reported)}\n`);
        return;
    }

    const mixed = new Set(lineup).size > 1;
    const orders = mixed && rotate && !fixedOrder && !teams ? seatingOrders(lineup) : [lineup];
    const deals = Math.ceil(games / playerCount);
    if (!onlySeed && orders.length > 1) {
        console.log(`Each deal seats the strategies in one of ${orders.length} orders round the table, in turn${deals % orders.length !== 0 ? ` (${deals} deals isn't a multiple of ${orders.length}, so some orders get one deal more)` : ''}`);
    }
    const plan = onlySeed
        ? [{ seed: onlySeed, lineup }]
        : Array.from({ length: games }, (_, index) => {
            if (!mixed || !rotate) {
                return { seed: `${baseSeed}-${index + 1}`, lineup };
            }
            const deal = Math.floor(index / playerCount);
            return { seed: `${baseSeed}-${deal + 1}`, lineup: rotated(orders[deal % orders.length], index % playerCount) };
        });

    const results = new Array(plan.length);
    const started = Date.now();
    let next = 0;
    const worker = async () => {
        while (next < plan.length) {
            const index = next++;
            const { seed, lineup: seats } = plan[index];
            const gameStarted = Date.now();
            const result = await playInOwnProcessAsync(seed, seats);
            results[index] = result;
            const winners = result.winners.length ? ` winners: ${result.winners.join(', ')}` : '';
            const lineupText = mixed ? ` [${seats.join(',')}]` : '';
            console.log(`${seed}${lineupText}: ${result.outcome} after ${result.answers} answers, round ${result.rounds}${winners}, ${result.errors.length} error(s), ${((Date.now() - gameStarted) / 1000).toFixed(1)}s`);
            for (const error of result.errors) {
                console.log(`    ${error.severity ?? 'error'}: ${error.message.split('\n')[0]}`);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, plan.length) }, () => worker()));

    const byOutcome = {};
    for (const result of results) {
        byOutcome[result.outcome] = (byOutcome[result.outcome] ?? 0) + 1;
    }
    const withErrors = results.filter((result) => result.errors.length > 0).length;
    const ended = results.filter((result) => result.outcome === 'ended');
    const averageRounds = ended.length ? (ended.reduce((total, result) => total + result.rounds, 0) / ended.length).toFixed(1) : '-';
    console.log(`\n${results.length} games in ${((Date.now() - started) / 1000).toFixed(0)}s: ${JSON.stringify(byOutcome)}, ${withErrors} with errors, ${averageRounds} rounds on average`);

    const strategies = summariseStrategies(results);
    if (mixed && strategies.length > 0) {
        console.log(`Win rates over the ${ended.length} games that ended (a fair share is ${(100 / (teams ? 2 : playerCount)).toFixed(1)}%):`);
        for (const entry of strategies) {
            console.log(`    ${entry.strategy}: ${entry.wins.toFixed(1)} wins in ${entry.seats} seats = ${(entry.rate * 100).toFixed(1)}% (±${(entry.margin * 100).toFixed(1)})`);
        }
    }

    const standings = teams ? [] : summariseStandings(results);
    if (mixed && standings.length > 0) {
        console.log('Standing at the end (base HP left less the most any other player has left; eliminated counts 0 HP):');
        for (const entry of standings) {
            console.log(`    ${entry.strategy}: ${entry.mean >= 0 ? '+' : ''}${entry.mean.toFixed(2)} on average, eliminated in ${entry.eliminated} of ${entry.seats} seats`);
        }
    }

    const seats = summariseSeats(results);
    if (ended.length > 0) {
        const describe = (entries) => entries.map((entry, index) => `${index + 1}: ${entry.wins.toFixed(1)}/${entry.games}`).join(', ');
        console.log(`Wins by seat: ${describe(seats.bySeat)}`);
        console.log(`Wins by place in the first round's turn order (1 had the initiative): ${describe(seats.byTurnPlace)}`);
    }

    const planStats = results.flatMap((result) => result.plans ?? []).map((plan) => plan.stats);
    if (planStats.length > 0) {
        const sum = (key) => planStats.reduce((total, stats) => total + stats[key], 0);
        console.log(`Plans: ${sum('plans')} asked for, ${planStats.reduce((total, stats) => total + stats.failures.length, 0)} failed, ${(sum('planningMs') / Math.max(1, sum('plans')) / 1000).toFixed(1)}s each, the wait for other games' plans included (a Diplomat's times below count it)`);
    }

    const decisionTimes = summariseDecisionTimes(results);
    if (decisionTimes.length > 0) {
        console.log('Time to decide:');
        for (const entry of decisionTimes) {
            console.log(`    ${entry.strategy}: ${entry.meanMs.toFixed(2)} ms a decision (${entry.decisions}), ${entry.actionMeanMs.toFixed(2)} ms in an action window (${entry.actionDecisions}), slowest ${entry.slowestMs.toFixed(1)} ms (${entry.slowestSeed})`);
        }
    }

    if (jsonOut) {
        fs.writeFileSync(jsonOut, JSON.stringify({ lineup, playerCount, teams, baseSeed, rotate, orders, variants, strategies, standings, seats, decisionTimes, results }, null, 2));
        console.log(`details: ${jsonOut}`);
    }
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
