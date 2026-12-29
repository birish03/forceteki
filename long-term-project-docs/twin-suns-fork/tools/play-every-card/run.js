/* eslint no-console:0 */
/**
 * Plays every card with random answers and lists what stops the game (../../CARD-AUDIT.md). It finds crashes, not wrong
 * rules. Run it after a merge from upstream, from the repository's folder, after a build:
 *
 *   node long-term-project-docs/twin-suns-fork/tools/play-every-card/run.js [options]
 *
 *   --teams                 2v2 instead of three players
 *   --seed=<text>           other random answers (default: a)
 *   --answers=<n>           answers per game (default: 45)
 *   --only=<name>,<name>    only these cards
 *   --away=hand|deck|defeat the card has left play before its own triggered abilities resolve
 *   --variant=clone         a Clone of every unit
 *   --variant=stolen        every unit, owned by an opponent
 *   --variant=second-copy   a second copy of every unique unit, defeated before its "When Played" resolves
 *   --variant=replaced      opponents have cards whose defeat is replaced (L3-37, Luke Skywalker as a Pilot)
 *   --variant=fragile       every base is nearly defeated, so players are eliminated in the middle of abilities
 *   --double-attack [--duel]  every card around an attack on two units, of two opponents or of one, instead of the above
 *   --all                   every one of these runs, one after the other (about 15 minutes)
 *
 * Each run takes about a minute with the default 14 workers (--workers=<n>). Exits with 1 when something stopped a game.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseArgs } = require('util');

const { values: options } = parseArgs({
    options: {
        teams: { type: 'boolean', default: false },
        seed: { type: 'string', default: 'a' },
        answers: { type: 'string', default: '45' },
        only: { type: 'string' },
        away: { type: 'string' },
        variant: { type: 'string' },
        'double-attack': { type: 'boolean', default: false },
        duel: { type: 'boolean', default: false },
        all: { type: 'boolean', default: false },
        workers: { type: 'string', default: String(Math.min(14, Math.max(1, os.cpus().length - 4))) },
    }
});

const awayZones = ['hand', 'deck', 'defeat'];
const variants = ['clone', 'stolen', 'second-copy', 'replaced', 'fragile'];
if ((options.away && !awayZones.includes(options.away)) || (options.variant && !variants.includes(options.variant))) {
    throw new Error(`--away is one of ${awayZones.join(', ')}; --variant is one of ${variants.join(', ')}`);
}

function runWorker(settings, logFile) {
    return new Promise((resolve) => {
        const spec = path.join(__dirname, settings.doubleAttack ? 'double-attack.spec.js' : 'every-card.spec.js');
        const log = fs.openSync(logFile, 'w');
        const child = spawn(
            process.execPath,
            ['--enable-source-maps', 'node_modules/jasmine/bin/jasmine', '--config=./jasmine-game.json', '--random=false', path.relative(process.cwd(), spec).replace(/\\/g, '/')],
            { stdio: ['ignore', log, log], env: { ...process.env, NODE_ENV: 'test', EVERY_CARD: JSON.stringify(settings) } }
        );
        child.on('close', () => {
            fs.closeSync(log);
            resolve(fs.readFileSync(logFile, 'utf8').match(/(\d+) specs?, (\d+) failures?/)
                ?.slice(1)
                .map(Number) ?? null);
        });
    });
}

async function run(title, settings) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'every-card-'));
    const workers = settings.only ? 1 : Number(options.workers);
    const results = await Promise.all(Array.from({ length: workers }, (_, worker) =>
        runWorker({ ...settings, worker, workers, out: path.join(folder, `${worker}.jsonl`) }, path.join(folder, `${worker}.log`))));
    const lines = fs.readdirSync(folder).filter((file) => file.endsWith('.jsonl'))
        .flatMap((file) => fs.readFileSync(path.join(folder, file), 'utf8').trim()
            .split('\n'))
        .map((line) => JSON.parse(line));

    const played = results.reduce((total, result) => total + (result?.[0] ?? 0), 0);
    // a worker that ends without a result, or with a failure jasmine itself reports, has not played its part
    const broken = results.filter((result) => !result || result[1] > 0).length;
    const errors = lines.filter((line) => line.kind === 'error');
    const count = (kind) => lines.filter((line) => line.kind === kind).length;
    console.log(`${title}: ${played} played, ${errors.length} stopped the game` +
      `${settings.away ? `, ${count('went away')} resolved an ability after leaving` : ''}${count('not reached') ? `, ${count('not reached')} never got there` : ''}` +
      `${broken ? `, ${broken} WORKERS FAILED (see ${folder})` : ''}`);

    const byCause = Map.groupBy(errors, (error) => `${error.message.replace(/player\d/g, 'playerN')}\n    at ${error.frames.filter((frame) => !frame.includes('Contract')).slice(0, 5)
        .join('\n    at ')}`);
    for (const [cause, stopped] of [...byCause].sort(([, a], [, b]) => b.length - a.length)) {
        console.log(`\n  ${stopped.length}x ${cause}`);
        for (const { card, scenario, recent } of stopped.slice(0, 12)) {
            console.log(`      ${card}${scenario ? ` [${scenario}]` : ''}, after ${recent.at(-1) ?? 'the setup'}`);
        }
    }
    if (!broken) {
        fs.rmSync(folder, { recursive: true });
    }
    return errors.length + broken;
}

async function main() {
    const base = { seed: options.seed, answers: Number(options.answers), only: options.only?.split(','), teams: options.teams };
    if (!options.all) {
        const title = options['double-attack']
            ? `Attacks on two units of ${options.duel ? 'one opponent' : 'two opponents'}`
            : [options.teams ? '2v2' : 'Three players', options.variant, options.away && `away: ${options.away}`].filter(Boolean).join(', ');
        return run(title, { ...base, variant: options.variant, away: options.away, doubleAttack: options['double-attack'], duel: options.duel });
    }
    let stopped = 0;
    for (const teams of [false, true]) {
        const mode = teams ? '2v2' : 'Three players';
        stopped += await run(mode, { ...base, teams });
        for (const variant of variants) {
            stopped += await run(`${mode}, ${variant}`, { ...base, teams, variant });
        }
        for (const away of awayZones) {
            stopped += await run(`${mode}, away: ${away}`, { ...base, teams, away });
        }
    }
    for (const duel of [false, true]) {
        stopped += await run(`Attacks on two units of ${duel ? 'one opponent' : 'two opponents'}`, { ...base, doubleAttack: true, duel });
    }
    return stopped;
}

main().then((stopped) => {
    process.exitCode = stopped > 0 ? 1 : 0;
});
