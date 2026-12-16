// Track L (LLM bots), the model bake-off (L2, long-term-project-docs/twin-suns-fork/TRACK-L-LLM-BOTS.md). Writes a set
// of real prompts read from self-play games, then runs them against a model server to measure how fast it answers, how
// often its answer has the shape asked for, and whether it reads the table and the chat as a good answer would. Runs the
// built server (npm run build first). The folder it writes is not committed.
//
//   node scripts/llm-bot-prompts.js write [--out llm-bakeoff] [--games 5] [--per-game 3] [--seed llm-prompts]
//   node scripts/llm-bot-prompts.js run [--in llm-bakeoff] [--endpoint <url>] [--model <name>] [--label <name>]
//                                       [--timeout 60000] [--max-tokens 800] [--temperature 0.4] [--limit <n>]
//                                       [--reasoning-effort none|low|medium|high]
//
// write: plays --games self-play games between Normal bots with the four precons and reads up to --per-game positions
// from the first seat's view (its first action of a round, spread evenly from round 2 to the game's last round). For each
// it writes a plan prompt and one for an answer to a canned chat line naming real units on that board, taking the 8 lines
// in turn: llm-bakeoff/prompts.jsonl, one prompt a line, and llm-bakeoff/prompts/<id>.txt, each as the model reads it.
//
// run: sends every prompt in turn to an OpenAI-compatible server (Ollama: http://localhost:11434/v1; llama.cpp's
// llama-server: http://localhost:8080/v1), asking for JSON of the prompt's schema, after one untimed request that loads
// the model. --endpoint and --model default to LLM_BOT_ENDPOINT and LLM_BOT_MODEL; a server that wants a key gets
// LLM_BOT_API_KEY. The plans go first and then the negotiations: one straight after the plan for the same table would find
// nearly its whole prompt in the server's cache, and look faster than it is in a game. It writes results-<label>.jsonl
// (every answer and its checks) and results-<label>.md (a summary table, then each answer), and prints the summary.
// --label defaults to the model's name, and the reasoning effort if one is given.
//
// --reasoning-effort (or LLM_BOT_REASONING_EFFORT) is for a model that can think before it answers: none turns thinking
// off. Ollama lets such a model think unless told otherwise, and what it thinks counts towards --max-tokens, so give a
// run with thinking more of them (4000) and a longer --timeout.
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const mode = args[0];
const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
};

const buildRoot = path.join(__dirname, '../build/server');
process.env.ENVIRONMENT = process.env.ENVIRONMENT ?? 'development';

async function writeAsync() {
    const { buildPromptSetAsync } = require(path.join(buildRoot, 'game/bots/llm/PromptSet'));
    const { LocalFolderCardDataGetter } = require(path.join(buildRoot, 'utils/cardData/LocalFolderCardDataGetter'));
    const { DeckValidator } = require(path.join(buildRoot, 'utils/deck/DeckValidator'));

    const out = option('out', 'llm-bakeoff');
    const cardDataGetter = await LocalFolderCardDataGetter.createAsync(path.join(__dirname, '../test/json'), false);
    const deckValidator = await DeckValidator.createAsync(cardDataGetter);
    const records = await buildPromptSetAsync({
        cardDataGetter,
        deckValidator,
        games: Number(option('games', 5)),
        positionsPerGame: Number(option('per-game', 3)),
        seed: option('seed', 'llm-prompts'),
        log: (line) => console.log(line),
    });

    fs.mkdirSync(path.join(out, 'prompts'), { recursive: true });
    fs.writeFileSync(path.join(out, 'prompts.jsonl'), records.map((record) => JSON.stringify(record)).join('\n') + '\n');
    for (const record of records) {
        const text = record.messages.map((message) => `=== ${message.role.toUpperCase()} ===\n${message.content}`).join('\n\n');
        fs.writeFileSync(path.join(out, 'prompts', `${record.id}.txt`), text + '\n');
    }

    const promptChars = records.map((record) => record.messages.reduce((total, message) => total + message.content.length, 0));
    const meanChars = Math.round(promptChars.reduce((a, b) => a + b, 0) / Math.max(1, records.length));
    console.log(`\n${records.length} prompts in ${out}/ (${records.filter((r) => r.kind === 'plan').length} plans, ` +
      `${records.filter((r) => r.kind === 'negotiation').length} negotiations); about ${meanChars} characters ` +
      `(~${Math.round(meanChars / 4)} tokens) each`);
}

async function runAsync() {
    const { LlmClient, LlmRequestPriority, isLlmReasoningEffort, buildLlmClientConfigFromEnvironment } = require(path.join(buildRoot, 'utils/llm/LlmClient'));
    const { RealHttpClient } = require(path.join(buildRoot, 'utils/RealHttpClient'));
    const { RealScheduler } = require(path.join(buildRoot, 'utils/RealScheduler'));
    const { buildAnswerSchema } = require(path.join(buildRoot, 'game/bots/llm/Prompts'));
    const { scoreAnswer } = require(path.join(buildRoot, 'game/bots/llm/PromptSet'));

    const dir = option('in', 'llm-bakeoff');
    const fromEnvironment = buildLlmClientConfigFromEnvironment() ?? {};
    const endpoint = (option('endpoint', fromEnvironment.endpoint) ?? '').replace(/\/+$/, '');
    const model = option('model', fromEnvironment.model);
    if (!endpoint || !model) {
        console.error('Give --endpoint and --model (or set LLM_BOT_ENDPOINT and LLM_BOT_MODEL)');
        process.exit(2);
    }
    const reasoningEffort = option('reasoning-effort', fromEnvironment.reasoningEffort);
    if (reasoningEffort && !isLlmReasoningEffort(reasoningEffort)) {
        console.error(`--reasoning-effort is none, low, medium or high, not ${reasoningEffort}`);
        process.exit(2);
    }
    const name = reasoningEffort ? `${model} (reasoning effort ${reasoningEffort})` : model;
    const label = option('label', reasoningEffort ? `${model}-${reasoningEffort}` : model).replace(/[^\w.-]+/g, '_');
    const config = {
        endpoint,
        model,
        timeoutMs: Number(option('timeout', 60000)),
        ...(process.env.LLM_BOT_API_KEY && { apiKey: process.env.LLM_BOT_API_KEY }),
        ...(reasoningEffort && { reasoningEffort }),
    };
    const client = new LlmClient(config, new RealHttpClient(), new RealScheduler());
    if (!await client.checkHealthAsync()) {
        console.error(`No model server answers at ${endpoint}/models`);
        process.exit(2);
    }

    const limit = Number(option('limit', Infinity));
    const records = fs.readFileSync(path.join(dir, 'prompts.jsonl'), 'utf8')
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line))
        .sort((a, b) => Number(a.kind === 'negotiation') - Number(b.kind === 'negotiation'))
        .slice(0, limit);

    const request = (record) => ({
        messages: record.messages,
        schemaName: record.kind,
        schema: buildAnswerSchema(record.kind, record.handles),
        priority: LlmRequestPriority.Plan,
        maxTokens: Number(option('max-tokens', 800)),
        temperature: Number(option('temperature', 0.4)),
    });

    // Ollama loads a model on its first request, which can take longer than any answer: that request is not timed
    if (records.length > 0) {
        console.log('Warming up the model (not timed)...');
        const warmUp = await client.completeJsonAsync({ ...request(records[0]), maxTokens: 16, timeoutMs: 300_000 });
        console.log(`Warmed up in ${(warmUp.latencyMs / 1000).toFixed(1)} s\n`);
    }

    const results = [];
    for (const [index, record] of records.entries()) {
        const result = await client.completeJsonAsync(request(record));
        const checks = result.ok ? scoreAnswer(record, result.value) : [];
        results.push({ id: record.id, kind: record.kind, persona: record.persona, template: record.incoming?.template, result, checks });
        const status = result.ok
            ? `${checks.filter((check) => check.passed).length}/${checks.length} checks`
            : `${result.failure}: ${result.detail.slice(0, 120)}`;
        console.log(`[${index + 1}/${records.length}] ${record.id}: ${(result.latencyMs / 1000).toFixed(1)} s, ${status}`);
    }

    fs.writeFileSync(path.join(dir, `results-${label}.jsonl`), results.map((entry) => JSON.stringify(entry)).join('\n') + '\n');
    const summary = summarise(results, name, endpoint);
    fs.writeFileSync(path.join(dir, `results-${label}.md`), summary + '\n\n' + answersMarkdown(results));
    console.log('\n' + summary);
}

function summarise(results, model, endpoint) {
    const rows = ['plan', 'negotiation', 'all'].map((kind) => {
        const ofKind = results.filter((entry) => kind === 'all' || entry.kind === kind);
        const answered = ofKind.filter((entry) => entry.result.ok);
        const latencies = ofKind.map((entry) => entry.result.latencyMs).sort((a, b) => a - b);
        const checks = answered.flatMap((entry) => entry.checks);
        const tokens = answered.filter((entry) => entry.result.usage);
        const promptTokens = mean(tokens.map((entry) => entry.result.usage.promptTokens));
        const completionTokens = mean(tokens.map((entry) => entry.result.usage.completionTokens));
        const answerTokens = tokens.reduce((total, entry) => total + entry.result.usage.completionTokens, 0);
        const answerSeconds = tokens.reduce((total, entry) => total + entry.result.latencyMs, 0) / 1000;
        const writeSpeed = tokens.length > 0 ? answerTokens / answerSeconds : NaN;
        const cells = [
            kind,
            ofKind.length,
            percent(answered.length, ofKind.length),
            percent(checks.filter((c) => c.passed).length, checks.length),
            seconds(mean(latencies)),
            seconds(quantile(latencies, 0.9)),
            round(promptTokens),
            round(completionTokens),
            round(writeSpeed),
        ];
        return `| ${cells.join(' | ')} |`;
    });

    const failures = {};
    for (const entry of results.filter((item) => !item.result.ok)) {
        failures[entry.result.failure] = (failures[entry.result.failure] ?? 0) + 1;
    }
    const checkRates = {};
    for (const check of results.flatMap((entry) => entry.checks)) {
        checkRates[check.name] = checkRates[check.name] ?? { passed: 0, total: 0 };
        checkRates[check.name].total++;
        checkRates[check.name].passed += check.passed ? 1 : 0;
    }

    const when = new Date().toISOString()
        .slice(0, 16)
        .replace('T', ' ');
    const failureText = Object.entries(failures).map(([failure, count]) => `${failure} ${count}`);
    const checkText = Object.entries(checkRates).map(([name, rate]) => `${name} ${rate.passed}/${rate.total}`);
    return [
        `## ${model} (${endpoint}), ${when}`,
        '',
        '| Prompts | n | Answered in shape | Checks passed | Mean time | 90% within | Prompt tokens | Answer tokens | Tokens/s (whole request) |',
        '|---|---|---|---|---|---|---|---|---|',
        ...rows,
        '',
        `Failures: ${failureText.length > 0 ? failureText.join(', ') : 'none'}`,
        '',
        `Checks: ${checkText.join(', ')}`,
    ].join('\n');
}

function answersMarkdown(results) {
    return results.map((entry) => {
        const header = `### ${entry.id} (${entry.persona}${entry.template ? `, ${entry.template}` : ''}): ${seconds(entry.result.latencyMs)}`;
        if (!entry.result.ok) {
            return `${header}\n\n**${entry.result.failure}**: ${entry.result.detail}`;
        }
        const failed = entry.checks.filter((check) => !check.passed).map((check) => `${check.name}${check.detail ? ` (${check.detail})` : ''}`);
        return `${header}\n\n${failed.length > 0 ? `Failed: ${failed.join('; ')}\n\n` : ''}\`\`\`json\n${JSON.stringify(entry.result.value, null, 2)}\n\`\`\``;
    }).join('\n\n');
}

const mean = (values) => (values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : NaN);
const quantile = (sorted, q) => (sorted.length > 0 ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : NaN);
const percent = (part, whole) => (whole > 0 ? `${Math.round((100 * part) / whole)}%` : '—');
const seconds = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : '—');
const round = (value) => (Number.isFinite(value) ? String(Math.round(value)) : '—');

const modes = { write: writeAsync, run: runAsync };
if (!modes[mode]) {
    console.error('Usage: node scripts/llm-bot-prompts.js write|run [options] (see the top of this file)');
    process.exit(2);
}
modes[mode]().catch((error) => {
    console.error(error);
    process.exit(1);
});
