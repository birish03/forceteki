import http from 'http';

/**
 * Track L, L5: the gate between a game server elsewhere and the model server on the PC that runs the Diplomats' model
 * (HOSTING.md, "The Diplomats"). The game server reaches the PC over Tailscale, which forwards to the gate, and the gate
 * passes on only what a Diplomat asks for ({@link LlmClient}): the list of models, which is its health check, and an
 * answer from the one model it was set up with. Everything else a model server offers (Ollama's downloads, deletions,
 * new models and the like) is refused, and so is a burst of questions, so the game server can use the PC's model and
 * nothing else of it.
 *
 * `scripts/model-gate.js` runs it.
 */
export interface IModelGateOptions {

    /** The model server's address, e.g. `http://127.0.0.1:11434` (Ollama) */
    upstream: string;

    /** The model callers may ask, as the model server names it (the game server's `LLM_BOT_MODEL`) */
    model: string;

    /** Each request refused or failed, for the gate's window */
    log?: (line: string) => void;
}

/** The largest question passed on: a Diplomat's request with the whole of a 16k context is a few hundred kilobytes */
export const MODEL_GATE_MAX_BODY_BYTES = 1_048_576;

/** Questions the model may be working on at once: the game server asks one at a time, and checks its health between */
export const MODEL_GATE_MAX_QUESTIONS = 2;

/** How long the model server may take, past the game server's own limit (`LLM_BOT_TIMEOUT_MS`) */
export const MODEL_GATE_UPSTREAM_TIMEOUT_MS = 120_000;

enum GateRoute {
    Models = 'models',
    Question = 'question',
}

/** The gate's routes, by method and path: everything else is refused */
function routeOf(request: http.IncomingMessage): GateRoute | null {
    const path = new URL(request.url ?? '/', 'http://gate').pathname;
    if (request.method === 'GET' && path === '/v1/models') {
        return GateRoute.Models;
    }
    if (request.method === 'POST' && path === '/v1/chat/completions') {
        return GateRoute.Question;
    }
    return null;
}

/** A server that passes the requests a Diplomat makes on to the model server, and refuses all others. Not yet listening. */
export function createModelGate(options: IModelGateOptions): http.Server {
    const upstream = new URL(options.upstream);
    const log = options.log ?? (() => undefined);
    let questions = 0;

    const refuse = (request: http.IncomingMessage, response: http.ServerResponse, status: number, reason: string) => {
        log(`refused ${request.method} ${request.url}: ${reason}`);
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: reason }));
    };

    const passOn = (request: http.IncomingMessage, response: http.ServerResponse, path: string, body: Buffer | null, done: () => void) => {
        const forwarded = http.request({
            protocol: upstream.protocol,
            hostname: upstream.hostname,
            port: upstream.port,
            method: request.method,
            path,
            timeout: MODEL_GATE_UPSTREAM_TIMEOUT_MS,
            // only what the model server needs; it answers a request addressed to it on this machine (Ollama refuses others)
            headers: {
                host: `localhost:${upstream.port}`,
                ...(body && { 'content-type': 'application/json', 'content-length': body.length }),
            },
        }, (answer) => {
            response.writeHead(answer.statusCode ?? 502, { 'content-type': answer.headers['content-type'] ?? 'application/json' });
            answer.pipe(response);
            answer.on('end', done);
            answer.on('error', done);
        });
        forwarded.on('timeout', () => forwarded.destroy(new Error('the model server took too long')));
        forwarded.on('error', (error) => {
            done();
            if (!response.headersSent) {
                refuse(request, response, 502, `the model server: ${error.message}`);
            } else {
                response.destroy();
            }
        });
        // the caller went away: so may the question
        response.on('close', () => {
            if (!response.writableFinished) {
                forwarded.destroy();
            }
        });
        forwarded.end(body ?? undefined);
    };

    return http.createServer((request, response) => {
        const route = routeOf(request);
        if (route === null) {
            refuse(request, response, 404, 'not something the gate passes on');
            request.resume();
            return;
        }
        if (route === GateRoute.Models) {
            request.resume();
            passOn(request, response, '/v1/models', null, () => undefined);
            return;
        }

        if (questions >= MODEL_GATE_MAX_QUESTIONS) {
            refuse(request, response, 429, 'the model is busy');
            request.resume();
            return;
        }
        questions++;
        let released = false;
        const release = () => {
            if (!released) {
                released = true;
                questions--;
            }
        };

        const chunks: Buffer[] = [];
        let size = 0;
        request.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size <= MODEL_GATE_MAX_BODY_BYTES) {
                chunks.push(chunk);
            }
        });
        request.on('error', release);
        request.on('end', () => {
            if (size > MODEL_GATE_MAX_BODY_BYTES) {
                release();
                refuse(request, response, 413, 'the question is too long');
                return;
            }
            const body = Buffer.concat(chunks);
            let asked: unknown;
            try {
                asked = JSON.parse(body.toString('utf8'));
            } catch {
                release();
                refuse(request, response, 400, 'the question is not JSON');
                return;
            }
            const model = typeof asked === 'object' && asked !== null ? (asked as { model?: unknown }).model : undefined;
            if (model !== options.model) {
                release();
                refuse(request, response, 403, `only ${options.model} may be asked`);
                return;
            }
            passOn(request, response, '/v1/chat/completions', body, release);
        });
    });
}
