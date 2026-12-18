import http from 'http';
import type { AddressInfo } from 'net';

import { createModelGate, MODEL_GATE_MAX_BODY_BYTES } from '../../../../server/utils/llm/ModelGate';

/** What the model server was asked: method, path, Host header and body */
interface IAsked {
    method: string;
    path: string;
    host: string;
    body: string;
}

/** Starts `server` on a free port of this machine and returns its address */
function listenAsync(server: http.Server): Promise<string> {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

function closeAsync(server: http.Server): Promise<void> {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(() => resolve()));
}

/** A question for `model`, as the game server's LlmClient asks it */
const question = (model: string) => JSON.stringify({ model, messages: [{ role: 'user', content: 'Your move?' }] });

// Track L, L5: the game server reaches the PC's model through the gate, which lets it use the model and nothing else
describe('The model gate', function () {
    let asked: IAsked[];

    /** Holds the model server's answers to questions until the spec calls it, when set */
    let holdAnswers: Promise<void> | null;
    let modelServer: http.Server;
    let gate: http.Server;
    let gateAddress: string;
    let refusals: string[];

    beforeEach(async function () {
        asked = [];
        holdAnswers = null;
        refusals = [];
        modelServer = http.createServer((request, response) => {
            let body = '';
            request.on('data', (chunk) => (body += chunk));
            request.on('end', async () => {
                asked.push({ method: request.method, path: request.url, host: request.headers.host, body });
                if (request.url !== '/v1/models') {
                    await holdAnswers;
                }
                response.writeHead(200, { 'content-type': 'application/json' });
                response.end(JSON.stringify(request.url === '/v1/models' ? { data: [{ id: 'gemma' }] } : { choices: [{ message: { content: 'A move.' } }] }));
            });
        });
        const upstream = await listenAsync(modelServer);
        gate = createModelGate({ upstream, model: 'gemma', log: (line) => refusals.push(line) });
        gateAddress = await listenAsync(gate);
    });

    afterEach(async function () {
        await closeAsync(gate);
        await closeAsync(modelServer);
    });

    const ask = (path: string, init?: RequestInit) => fetch(`${gateAddress}${path}`, init);
    const post = (body: string) => ask('/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body });

    it('passes on the list of models and a question for its model, addressed as the model server accepts, with the answers', async function () {
        const models = await ask('/v1/models');
        const answer = await post(question('gemma'));

        expect(models.status).toBe(200);
        expect(await models.json()).toEqual({ data: [{ id: 'gemma' }] });
        expect(answer.status).toBe(200);
        expect(await answer.json()).toEqual({ choices: [{ message: { content: 'A move.' } }] });
        expect(asked.map(({ method, path, body }) => [method, path, body])).toEqual([
            ['GET', '/v1/models', ''],
            ['POST', '/v1/chat/completions', question('gemma')],
        ]);
        // Ollama answers only requests addressed to this machine
        expect(asked.every(({ host }) => host.startsWith('localhost:'))).toBeTrue();
        expect(refusals).toEqual([]);
    });

    it('passes on nothing else a model server offers', async function () {
        const others: [string, RequestInit][] = [
            ['/api/pull', { method: 'POST', body: JSON.stringify({ model: 'gemma' }) }],
            ['/api/delete', { method: 'DELETE', body: JSON.stringify({ model: 'gemma' }) }],
            ['/api/create', { method: 'POST', body: JSON.stringify({ model: 'gemma' }) }],
            ['/api/generate', { method: 'POST', body: question('gemma') }],
            ['/api/tags', { method: 'GET' }],
            ['/v1/completions', { method: 'POST', body: question('gemma') }],
            ['/v1/chat/completions', { method: 'GET' }],
            ['/v1/models', { method: 'DELETE' }],
            ['/v1/models/../../api/pull', { method: 'POST', body: JSON.stringify({ model: 'gemma' }) }],
            ['/', { method: 'GET' }],
        ];

        const statuses = [];
        for (const [path, init] of others) {
            statuses.push((await ask(path, init)).status);
        }

        expect(statuses).toEqual(others.map(() => 404));
        expect(asked).toEqual([]);
        expect(refusals.length).toBe(others.length);
    });

    it('refuses a question for another model, one that is not JSON, and one too long', async function () {
        const otherModel = await post(question('llama-400b'));
        const notJson = await post('a move, please');
        const tooLong = await post(JSON.stringify({ model: 'gemma', messages: [{ role: 'user', content: 'x'.repeat(MODEL_GATE_MAX_BODY_BYTES) }] }));
        const noModel = await post(JSON.stringify({ messages: [] }));

        expect([otherModel.status, notJson.status, tooLong.status, noModel.status]).toEqual([403, 400, 413, 403]);
        expect(asked).toEqual([]);
        // and is free for the next one
        expect((await post(question('gemma'))).status).toBe(200);
    });

    it('refuses a third question while the model works on two, and takes one again once it has answered', async function () {
        let answer: () => void;
        holdAnswers = new Promise((resolve) => (answer = resolve));
        const first = post(question('gemma'));
        const second = post(question('gemma'));
        while (asked.length < 2) {
            await new Promise((resolve) => setImmediate(resolve));
        }

        const third = await post(question('gemma'));
        // the health check is no question, and still passes
        const models = await ask('/v1/models');
        answer();

        expect(third.status).toBe(429);
        expect(models.status).toBe(200);
        expect([(await first).status, (await second).status]).toEqual([200, 200]);
        expect((await post(question('gemma'))).status).toBe(200);
    });

    it('says so when the model server is not there, and is free for the next question', async function () {
        await closeAsync(modelServer);

        const models = await ask('/v1/models');
        const answers = [await post(question('gemma')), await post(question('gemma')), await post(question('gemma'))];

        expect(models.status).toBe(502);
        expect(answers.map(({ status }) => status)).toEqual([502, 502, 502]);
    });
});
