import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Response as SupertestResponse } from 'supertest';
import { lockCards } from '../../../../server/profiles/LockCards';
import { profileLimits } from '../../../../server/profiles/Profiles';
import { manageProfilesAsync } from '../../../../server/scripts/profiles';
import type { RouteMethod } from '../../../helpers/server/RouteRecorder';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';

/** Profiles on a self-hosted server: a picture lock, and decks that can be opened on any device. */
describe('Profiles', function () {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'profiles-'));
    const picks = ['SOR_045', 'LOF_254', 'SOR_087'];
    const otherPicks = ['SOR_087', 'LOF_254', 'SOR_045'];
    const minuteMs = 60_000;

    const deckNamed = (name: string, id = 'deck-1') => ({
        id,
        name,
        updatedAt: 1000,
        isReady: true,
        decklist: {
            leader: { id: 'SOR_005', count: 1 },
            secondleader: { id: 'SOR_009', count: 1 },
            base: { id: 'SOR_019', count: 1 },
            deck: [{ id: 'SOR_045', count: 1 }, { id: 'SOR_046', count: 2 }],
        },
        piles: [{ id: 'pile', name: 'Openers', x: 10, y: 20, cards: [] }],
    });

    beforeEach(function () {
        fs.rmSync(folder, { recursive: true, force: true });
        fs.mkdirSync(folder);
    });

    afterAll(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    describe('on a server that keeps them', function () {
        serverIntegration(function (contextRef) {
            const callAsync = (method: RouteMethod, route: string, body?: Record<string, unknown>, token?: string): Promise<SupertestResponse> =>
                contextRef.harness.requestAsync(method, `/api/profiles${route}`, { body, headers: token ? { 'X-Profile-Token': token } : undefined });
            const createAsync = async (name: string): Promise<{ id: string; name: string; token: string }> => {
                const response = await callAsync('post', '', { name, picks });
                expect(response.status).withContext(JSON.stringify(response.body))
                    .toBe(200);
                return response.body.profile;
            };
            const saveAsync = (token: string, deck: ReturnType<typeof deckNamed>, baseVersion: number) => callAsync('put', `/own/decks/${deck.id}`, { deck, baseVersion }, token);
            const openAsync = (id: string, cards: unknown) => callAsync('post', `/${id}/open`, { picks: cards });

            it('open on another device with the three cards of the lock, in order', async function () {
                const alice = await createAsync('Alice');

                const list = await callAsync('get', '');
                expect(list.body).toEqual({ success: true, isAvailable: true, profiles: [{ id: alice.id, name: 'Alice', needsNewLock: false }], lockCards });

                expect((await openAsync(alice.id, otherPicks)).status).toBe(403);
                expect((await openAsync(alice.id, 'SOR_045')).status).toBe(403);
                const opened = await openAsync(alice.id, picks);
                expect(opened.status).toBe(200);
                expect(opened.body.profile).toEqual({ id: alice.id, name: 'Alice', token: jasmine.any(String) });
                expect(opened.body.profile.token).not.toBe(alice.token);

                // each device has its own way in
                await callAsync('post', '/own/close', {}, alice.token);
                expect((await callAsync('get', '/decks', undefined, alice.token)).status).toBe(401);
                expect((await callAsync('get', '/decks', undefined, opened.body.profile.token)).status).toBe(200);
            });

            it('lock for a while after several tries, even for the right cards', async function () {
                const { id, token } = await createAsync('Alice');

                const answers = await Promise.all(Array.from({ length: profileLimits.lockTries.count + 4 }, () => openAsync(id, otherPicks)));
                expect(answers.filter((answer) => answer.status === 403).length).toBe(profileLimits.lockTries.count);
                expect(answers.filter((answer) => answer.status === 429).length).toBe(4);

                const refused = await openAsync(id, picks);
                expect(refused.status).toBe(429);
                expect(refused.body.message).toContain('Try again in 15 minutes');
                // a device that has it open already isn't affected
                expect((await callAsync('get', '/decks', undefined, token)).status).toBe(200);

                await contextRef.harness.clock.advanceAsync(15 * minuteMs);
                expect((await openAsync(id, picks)).status).toBe(200);
            });

            it('need a name that is free and three different cards', async function () {
                await createAsync('Alice');

                expect((await callAsync('post', '', { name: ' alice ', picks })).status).toBe(409);
                expect((await callAsync('post', '', { name: '<b>', picks })).status).toBe(400);
                expect((await callAsync('post', '', { name: 'Bob', picks: ['SOR_045', 'SOR_045', 'SOR_087'] })).status).toBe(400);
                expect((await callAsync('post', '', { name: 'Bob', picks: ['SOR_045', 'SOR_087', 'SOR_001'] })).status).toBe(400);
                const together = await Promise.all(['Carol', 'carol'].map((name) => callAsync('post', '', { name, picks })));
                expect(together.map((response) => response.status).sort()).toEqual([200, 409]);
            });

            it('are made only so many at a time', async function () {
                const statuses: number[] = [];
                for (let index = 0; index <= profileLimits.newProfiles.count; index++) {
                    statuses.push((await callAsync('post', '', { name: `Player ${index}`, picks })).status);
                }

                expect(statuses.filter((status) => status === 200).length).toBe(profileLimits.newProfiles.count);
                expect(statuses.pop()).toBe(429);
            });

            it('keep decks whole, and list them for every friend with a profile', async function () {
                const alice = await createAsync('Alice');
                const bob = await createAsync('Bob');
                const deck = deckNamed('Rebels');

                expect((await saveAsync(alice.token, deck, 0)).body).toEqual({ success: true, version: 1 });

                const list = await callAsync('get', '/decks', undefined, bob.token);
                expect(list.body).toEqual({ success: true, ownId: bob.id, profiles: [
                    { id: alice.id, name: 'Alice', decks: [{ id: 'deck-1', name: 'Rebels', updatedAt: 1000, version: 1, leaders: ['SOR_005', 'SOR_009'], base: 'SOR_019', cardCount: 3, isReady: true }] },
                    { id: bob.id, name: 'Bob', decks: [] },
                ] });
                const opened = await callAsync('get', `/${alice.id}/decks/deck-1`, undefined, bob.token);
                expect(opened.body).toEqual({ success: true, version: 1, deck });

                // Bob can take a copy, but this only ever changes his own decks
                expect((await callAsync('delete', '/own/decks/deck-1', { baseVersion: 1 }, bob.token)).status).toBe(200);
                expect((await callAsync('get', `/${alice.id}/decks/deck-1`, undefined, bob.token)).status).toBe(200);
                expect((await callAsync('get', `/${alice.id}/decks/deck-1`)).status).toBe(401);
            });

            it('never lose a change made on another device', async function () {
                const { token } = await createAsync('Alice');
                await saveAsync(token, deckNamed('Rebels'), 0);

                expect((await saveAsync(token, deckNamed('Rebels, on the laptop'), 1)).body.version).toBe(2);
                // the phone still has the first version
                expect((await saveAsync(token, deckNamed('Rebels, on the phone'), 1)).status).toBe(409);
                expect((await callAsync('delete', '/own/decks/deck-1', { baseVersion: 1 }, token)).status).toBe(409);

                const { body } = await callAsync('get', '/decks', undefined, token);
                expect(body.profiles[0].decks[0]).toEqual(jasmine.objectContaining({ name: 'Rebels, on the laptop', version: 2 }));

                expect((await callAsync('delete', '/own/decks/deck-1', { baseVersion: 2 }, token)).status).toBe(200);
                expect((await callAsync('get', '/decks', undefined, token)).body.profiles[0].decks).toEqual([]);
                expect((await saveAsync(token, deckNamed('Rebels'), 2)).status).toBe(409);
            });

            it('save many decks at once', async function () {
                const { token } = await createAsync('Alice');

                const decks = Array.from({ length: 12 }, (_, index) => deckNamed(`Deck ${index}`, `deck-${index}`));
                const answers = await Promise.all(decks.map((deck) => saveAsync(token, deck, 0)));

                expect(answers.map((answer) => answer.status)).toEqual(decks.map(() => 200));
                expect((await callAsync('get', '/decks', undefined, token)).body.profiles[0].decks.length).toBe(12);
            });

            it('refuse what isn\'t a deck, or is too much of one', async function () {
                const { id, token } = await createAsync('Alice');
                const deck = deckNamed('Rebels');

                expect((await callAsync('put', '/own/decks/deck-2', { deck, baseVersion: 0 }, token)).status).toBe(400);
                expect((await callAsync('put', '/own/decks/deck-1', { deck: 'Rebels', baseVersion: 0 }, token)).status).toBe(400);
                expect((await callAsync('put', '/own/decks/..%2F..%2Fdeck', { deck: { ...deck, id: '../../deck' }, baseVersion: 0 }, token)).status).toBe(400);
                expect((await saveAsync(token, { ...deck, name: 'x'.repeat(profileLimits.deckLength) }, 0)).status).toBe(413);
                expect((await callAsync('get', `/${id}/decks/..%2Fprofile`, undefined, token)).status).toBe(404);
                expect(fs.readdirSync(path.join(folder, id))).toEqual(['profile.json']);
            });

            it('get a new lock from their owner, or from the next to open them once the host has reset it', async function () {
                const alice = await createAsync('Alice');
                await callAsync('put', '/own/lock', { picks: otherPicks }, alice.token);
                expect((await openAsync(alice.id, picks)).status).toBe(403);
                expect((await openAsync(alice.id, otherPicks)).status).toBe(200);

                expect(await manageProfilesAsync(folder, ['reset', 'alice'])).toContain('Forgot Alice\'s lock');
                expect((await callAsync('get', '')).body.profiles).toEqual([{ id: alice.id, name: 'Alice', needsNewLock: true }]);
                expect((await openAsync(alice.id, picks)).status).toBe(200);
                expect((await openAsync(alice.id, otherPicks)).status).toBe(403);
            });

            it('are listed and deleted by the host', async function () {
                const alice = await createAsync('Alice');
                await saveAsync(alice.token, deckNamed('Rebels'), 0);
                await createAsync('Bob');

                expect(await manageProfilesAsync(folder, ['list'])).toBe('Alice: 1 decks, 1 devices\nBob: 0 decks, 1 devices');
                await expectAsync(manageProfilesAsync(folder, ['delete', 'Carol'])).toBeRejectedWithError(/no profile called Carol.*Alice, Bob/);
                await manageProfilesAsync(folder, ['delete', 'Alice']);

                expect((await callAsync('get', '')).body.profiles.map((profile) => profile.name)).toEqual(['Bob']);
                expect((await callAsync('get', '/decks', undefined, alice.token)).status).toBe(401);
            });

            it('are in the folder without the cards of the lock or the devices\' tokens', async function () {
                const { id, token } = await createAsync('Alice');

                const written = fs.readFileSync(path.join(folder, id, 'profile.json'), 'utf8');
                expect(written).toContain('Alice');
                expect(written).not.toContain(picks[0]);
                expect(written).not.toContain(token.split('.')[1]);
            });
        }, { config: { profilesFolder: folder } });
    });

    describe('on a server without a folder for them', function () {
        serverIntegration(function (contextRef) {
            it('are not there', async function () {
                expect((await contextRef.harness.requestAsync('get', '/api/profiles')).body).toEqual(jasmine.objectContaining({ isAvailable: false, profiles: [] }));
                expect((await contextRef.harness.requestAsync('post', '/api/profiles', { body: { name: 'Alice', picks } })).status).toBe(404);
            });
        });
    });

    describe('the picture lock', function () {
        serverIntegration(function (contextRef) {
            it('shows cards that are in the card data', async function () {
                const { body } = await contextRef.harness.api.get('/api/deck-builder/cards');
                const printings = new Map<string, string>(body.cards.flatMap((card) => card.setCodes.map(({ set, number }) => [`${set}_${String(number).padStart(3, '0')}`, card.title])));

                expect(lockCards.filter((card) => !printings.get(card.id)?.includes(card.name))).toEqual([]);
            });
        });
    });
});
