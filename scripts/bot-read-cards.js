// Track B, B6: has a language model read every card once and fill in its profile (server/game/bots/cardSense/CardProfile.ts),
// for the bots to know what a card is worth beyond its stats.
//
//   node scripts/bot-read-cards.js [--only <name,...>] [--limit <n>] [--again]
//   node scripts/bot-read-cards.js --write
//
// Needs a build (npm run build) and a model: LLM_BOT_ENDPOINT and LLM_BOT_MODEL, as for the Diplomats, with
// LLM_BOT_REASONING_EFFORT=none for a thinking model. Reads the implemented cards of test/json/Card, bases aside, and keeps
// each answer in llm-bakeoff/card-reading/answers.jsonl as it comes, so it can be stopped and started again; a card already
// answered is asked again only with --again. --only reads just the cards named (internal names), --limit the first n.
// A card with no text gets a profile without asking. --write turns the answers into CardProfileData.ts.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const option = (name, fallback = null) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : fallback;
};

const repo = path.join(__dirname, '..');
const buildRoot = path.join(repo, 'build/server');
const { cards: implementedCards } = require(path.join(buildRoot, 'game/cards/Index'));
const { cardProfileAnswerSchema, CardThreat, KeepValue, KillPriority, PlayTiming, CardRole } = require(path.join(buildRoot, 'game/bots/cardSense/CardProfile'));
const { cardProfileMessages, hasCardText, hasNoLastingText, exampleCardAnswers } = require(path.join(buildRoot, 'game/bots/cardSense/CardProfilePrompt'));
const { LlmClient, LlmRequestPriority, buildLlmClientConfigFromEnvironment } = require(path.join(buildRoot, 'utils/llm/LlmClient'));
const { RealHttpClient } = require(path.join(buildRoot, 'utils/RealHttpClient'));
const { RealScheduler } = require(path.join(buildRoot, 'utils/RealScheduler'));

const cardFolder = path.join(repo, 'test/json/Card');
const answersFile = path.join(repo, 'llm-bakeoff/card-reading/answers.jsonl');
const dataFile = path.join(repo, 'server/game/bots/cardSense/CardProfileData.ts');

/** The implemented cards a profile is for, bases aside, by internal name */
function cardsToRead() {
    const found = [];
    for (const file of fs.readdirSync(cardFolder)) {
        const data = JSON.parse(fs.readFileSync(path.join(cardFolder, file), 'utf8'));
        const card = Array.isArray(data) ? data[0] : data;
        if (!card.types.includes('base') && implementedCards.has(card.id)) {
            found.push(card);
        }
    }
    return found.sort((a, b) => a.internalName.localeCompare(b.internalName));
}

/** The answers so far, by internal name: the last for each card */
function readAnswers() {
    const answers = new Map();
    if (fs.existsSync(answersFile)) {
        for (const line of fs.readFileSync(answersFile, 'utf8').split('\n')
            .filter(Boolean)) {
            const entry = JSON.parse(line);
            answers.set(entry.card, entry);
        }
    }
    return answers;
}

/** The profile of a card with no text: nothing beyond its stats, kept or resourced by what it costs */
function profileWithoutText(card) {
    return {
        reading: 'No text: only its stats.',
        threat: CardThreat.None,
        kill: KillPriority.Normal,
        keep: KeepValue.Low,
        timing: (card.cost ?? 0) <= 3 ? PlayTiming.Early : PlayTiming.Any,
        roles: (card.power ?? 0) >= (card.hp ?? 0) ? [CardRole.Attacker] : [CardRole.Defender],
        why: 'A plain unit: worth its stats, no more.',
    };
}

async function readCardsAsync() {
    const config = buildLlmClientConfigFromEnvironment({ LLM_BOT_TIMEOUT_MS: '120000', ...process.env });
    if (!config) {
        throw new Error('Reading the cards needs a model: set LLM_BOT_ENDPOINT and LLM_BOT_MODEL');
    }
    const client = new LlmClient(config, new RealHttpClient(), new RealScheduler());
    const only = option('only') ? new Set(option('only').split(',')) : null;
    const again = args.includes('--again');
    const answered = readAnswers();
    let todo = cardsToRead().filter((card) => (only ? only.has(card.internalName) : true));
    if (!again) {
        todo = todo.filter((card) => !answered.has(card.internalName));
    }
    if (option('limit')) {
        todo = todo.slice(0, Number(option('limit')));
    }
    fs.mkdirSync(path.dirname(answersFile), { recursive: true });
    console.log(`${todo.length} cards to read with ${config.model}`);

    const started = Date.now();
    let failures = 0;
    for (const [index, card] of todo.entries()) {
        const save = (answer, extra) => fs.appendFileSync(answersFile, JSON.stringify({ card: card.internalName, model: config.model, ...extra, answer }) + '\n');
        if (exampleCardAnswers.has(card.internalName)) {
            save(exampleCardAnswers.get(card.internalName), { source: 'example' });
            continue;
        }
        if (!hasCardText(card)) {
            save(profileWithoutText(card), { source: 'no text' });
            continue;
        }
        const result = await client.completeJsonAsync({
            messages: cardProfileMessages(card),
            schemaName: 'card_profile',
            schema: cardProfileAnswerSchema,
            priority: LlmRequestPriority.Plan,
            maxTokens: 400,
            temperature: 0,
        });
        if (!result.ok) {
            failures++;
            console.log(`${card.internalName}: failed, ${result.failure}: ${String(result.detail).slice(0, 200)}`);
            continue;
        }
        // a unit whose text all happens once has nothing to rate as a threat, however strong the model finds it
        const oneOffOnly = hasNoLastingText(card) && result.value.threat !== CardThreat.None;
        const answer = oneOffOnly ? { ...result.value, threat: CardThreat.None } : result.value;
        save(answer, { source: oneOffOnly ? 'model, threat none: no lasting text' : 'model', ms: result.latencyMs, tokens: result.usage });
        if ((index + 1) % 25 === 0 || only) {
            const perCard = (Date.now() - started) / (index + 1) / 1000;
            console.log(`${index + 1}/${todo.length}, ${perCard.toFixed(1)} s a card, ${failures} failed: ${card.internalName}: ${result.value.threat}, ${result.value.kill}, keep ${result.value.keep}: ${result.value.why}`);
        }
    }
    console.log(`done in ${((Date.now() - started) / 60000).toFixed(1)} min, ${failures} failed`);
}

/** A TypeScript string literal */
const quote = (text) => `'${String(text).replace(/\\/g, '\\\\')
    .replace(/'/g, '\\\'')
    .replace(/\s+/g, ' ')
    .trim()}'`;

/** A property name as the lint rules want it: quoted only when it must be */
const propertyName = (name) => ((/^[A-Za-z_$][\w$]*$/).test(name) ? name : quote(name));

/** The enum member's name for a value, to write the data as code */
function memberOf(enumObject, value) {
    const member = Object.keys(enumObject).find((key) => enumObject[key] === value);
    if (!member) {
        throw new Error(`No member of the enum for '${value}'`);
    }
    return member;
}

function writeData() {
    const answers = readAnswers();
    const cards = cardsToRead();
    const models = new Set();
    const lines = [];
    let missing = 0;
    for (const card of cards) {
        const entry = answers.get(card.internalName);
        if (!entry) {
            missing++;
            continue;
        }
        if (entry.source === 'model') {
            models.add(entry.model);
        }
        const answer = cardProfileAnswerSchema.parse(entry.answer);
        const roles = [...new Set(answer.roles)].map((role) => `R.${memberOf(CardRole, role)}`).join(', ');
        lines.push(`    ${propertyName(card.internalName)}: { threat: T.${memberOf(CardThreat, answer.threat)}, kill: X.${memberOf(KillPriority, answer.kill)}, ` +
          `keep: K.${memberOf(KeepValue, answer.keep)}, timing: P.${memberOf(PlayTiming, answer.timing)}, roles: [${roles}], why: ${quote(answer.why)} },`);
    }
    const header = [
        '/* eslint-disable forceteki/no-raw-token-text -- prose for people to read, never ability text the client renders */',
        `// Track B, B6: each card's profile, as ${[...models].join(' and ') || 'a model'} read it (scripts/bot-read-cards.js --write, ${new Date().toISOString()
            .slice(0, 10)}).`,
        '// Generated: corrections go in CardProfileCorrections.ts, which is read over this.',
        'import type { ICardProfile } from \'./CardProfile\';',
        'import { CardRole as R, CardThreat as T, KeepValue as K, KillPriority as X, PlayTiming as P } from \'./CardProfile\';',
        '',
        '/** Each implemented card\'s profile, bases aside, by internal name */',
        'export const CARD_PROFILES: Readonly<Record<string, ICardProfile>> = {',
    ];
    fs.writeFileSync(dataFile, [...header, ...lines, '};', ''].join('\n'));
    console.log(`wrote ${lines.length} profiles to ${path.relative(repo, dataFile)}${missing ? `; ${missing} cards have none yet` : ''}`);
}

if (args.includes('--write')) {
    writeData();
} else {
    readCardsAsync().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}
