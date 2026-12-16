// Runs the model gate (server/utils/llm/ModelGate.ts) on the PC that has the Diplomats' model, for a game server on
// another machine (Track L, L5; HOSTING.md, "The Diplomats"). Runs the built server (npm run build first).
//
//   node scripts/model-gate.js [--model gemma4:12b] [--port 11435] [--upstream http://127.0.0.1:11434]
//
// It listens on this machine only (127.0.0.1): Tailscale forwards the game server's requests to it
// (`tailscale serve --bg --tcp 11435 tcp://127.0.0.1:11435`), and it passes on the model list and questions for the one
// model named, and nothing else. The model is also read from LLM_BOT_MODEL. Stop it with Ctrl+C.

const { createModelGate } = require('../build/server/utils/llm/ModelGate');

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback;
}

const model = option('model', process.env.LLM_BOT_MODEL);
const port = Number(option('port', '11435'));
const upstream = option('upstream', 'http://127.0.0.1:11434');
if (!model) {
    console.error('Name the model the game server asks for: --model <name>, or LLM_BOT_MODEL.');
    process.exit(1);
}

const time = () => new Date().toLocaleTimeString();
const gate = createModelGate({ upstream, model, log: (line) => console.log(`${time()} ${line}`) });
gate.on('error', (error) => {
    console.error(`The gate could not start: ${error.message}`);
    process.exit(1);
});
gate.listen(port, '127.0.0.1', () => {
    console.log(`${time()} Model gate on 127.0.0.1:${port}: ${model} at ${upstream}, and nothing else. Ctrl+C stops it.`);
});
