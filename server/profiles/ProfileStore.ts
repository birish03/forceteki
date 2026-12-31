import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { logger } from '../logger';

/** What the lists show of a saved deck, without opening it */
export interface IDeckSummary {
    id: string;
    name: string;

    /** When the player last changed it, by the clock of the device they did it on */
    updatedAt: number;

    /** Goes up by one each time the deck is saved, so a device can tell whether its copy is the latest */
    version: number;

    /** Printings, as decklists write them */
    leaders: string[];
    base: string | null;
    cardCount: number;

    /** Whether it can be played, as the deck builder judged when it was saved */
    isReady: boolean;
}

export interface IProfileLock {
    salt: string;
    hash: string;
}

/** A browser that opened the profile, which it needn't do again */
export interface IProfileDevice {
    tokenHash: string;
    lastUsed: number;
}

export interface IProfileRecord {
    id: string;
    name: string;
    createdAt: string;

    /** Null once the host has reset it: the next to open the profile picks a new one */
    lock: IProfileLock | null;
    devices: IProfileDevice[];
    decks: IDeckSummary[];
}

/**
 * The players' profiles and decks as files, on a self-hosted server: `<folder>/<profile>/profile.json`, with each deck
 * beside it in `decks/`. Nothing is kept in memory, so the host can look at, back up and restore the folder, and change a
 * profile with `server/scripts/profiles.ts`, while the server runs.
 */
export class ProfileStore {
    /** By what is being changed: the last of the changes waiting for each other */
    private readonly queues = new Map<string, Promise<unknown>>();

    public constructor(private readonly folder: string) {}

    /** Whether the folder can be written to, making it if it isn't there */
    public canWrite(): boolean {
        try {
            fs.mkdirSync(this.folder, { recursive: true });
            const probe = path.join(this.folder, `.probe-${randomUUID()}`);
            fs.writeFileSync(probe, '');
            fs.rmSync(probe);
            return true;
        } catch (error) {
            logger.error('ProfileStore: the folder for profiles cannot be written to, so there are none', { error: { message: error.message } });
            return false;
        }
    }

    public async getAllAsync(): Promise<IProfileRecord[]> {
        const folders = await fs.promises.readdir(this.folder);
        const profiles = await Promise.all(folders.map((id) => this.getAsync(id)));
        return profiles.filter((profile) => profile !== null).sort((a, b) => a.name.localeCompare(b.name));
    }

    /** A profile, or null if there is none with that id (or its file cannot be read, which is logged) */
    public async getAsync(id: string): Promise<IProfileRecord | null> {
        return this.isId(id) ? await this.readAsync<IProfileRecord>(this.profileFile(id)) : null;
    }

    /** Runs `change` once every other change to `subject` before it is done, so that none undoes another */
    public async inTurnAsync<TResult>(subject: string, change: () => Promise<TResult>): Promise<TResult> {
        const turn = (this.queues.get(subject) ?? Promise.resolve()).then(change, change);
        const settled = turn.catch(() => undefined);
        this.queues.set(subject, settled);
        try {
            return await turn;
        } finally {
            if (this.queues.get(subject) === settled) {
                this.queues.delete(subject);
            }
        }
    }

    public async saveAsync(profile: IProfileRecord): Promise<void> {
        await fs.promises.mkdir(path.dirname(this.profileFile(profile.id)), { recursive: true });
        await this.writeAsync(this.profileFile(profile.id), profile);
    }

    public async deleteAsync(id: string): Promise<void> {
        if (this.isId(id)) {
            await fs.promises.rm(path.join(this.folder, id), { recursive: true, force: true });
        }
    }

    public async getDeckAsync(profileId: string, deckId: string): Promise<unknown> {
        return this.isId(profileId) && ProfileStore.isDeckId(deckId) ? await this.readAsync(this.deckFile(profileId, deckId)) : null;
    }

    public async saveDeckAsync(profileId: string, deckId: string, deck: object): Promise<void> {
        await fs.promises.mkdir(path.dirname(this.deckFile(profileId, deckId)), { recursive: true });
        await this.writeAsync(this.deckFile(profileId, deckId), deck);
    }

    public async deleteDeckAsync(profileId: string, deckId: string): Promise<void> {
        await fs.promises.rm(this.deckFile(profileId, deckId), { force: true });
    }

    /** Deck ids come from the browser and name files, so they are only what the deck builder makes */
    public static isDeckId(id: unknown): id is string {
        return typeof id === 'string' && (/^[A-Za-z0-9-]{1,64}$/).test(id);
    }

    private isId(id: string): boolean {
        return (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/).test(id);
    }

    private profileFile(id: string): string {
        return path.join(this.folder, id, 'profile.json');
    }

    private deckFile(profileId: string, deckId: string): string {
        return path.join(this.folder, profileId, 'decks', `${deckId}.json`);
    }

    private async readAsync<TContent>(file: string): Promise<TContent | null> {
        try {
            return JSON.parse(await fs.promises.readFile(file, 'utf8')) as TContent;
        } catch (error) {
            if (error.code !== 'ENOENT') {
                logger.error('ProfileStore: could not read a file', { file: path.relative(this.folder, file), error: { message: error.message } });
            }
            return null;
        }
    }

    /** Written beside the old file and then put in its place, so a crash leaves one or the other whole */
    private async writeAsync(file: string, content: object): Promise<void> {
        const written = `${file}.${randomUUID()}.new`;
        await fs.promises.writeFile(written, JSON.stringify(content));
        await fs.promises.rename(written, file);
    }
}
