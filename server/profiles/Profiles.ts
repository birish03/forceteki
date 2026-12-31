import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import type { IScheduler } from '../utils/IScheduler';
import { SlidingWindowRateLimiter } from '../utils/SlidingWindowRateLimiter';
import { AnonymousUser } from '../utils/user/User';
import { isLockPick } from './LockCards';
import type { IDeckSummary, IProfileDevice, IProfileLock, IProfileRecord } from './ProfileStore';
import { ProfileStore } from './ProfileStore';

const scryptAsync = promisify<string, string, number, Buffer>(scrypt);

/** Something asked for that cannot be done, with a message for the player and the HTTP status that goes with it */
export class ProfileRefusal extends Error {
    public constructor(message: string, public readonly status = 400) {
        super(message);
    }
}

export interface IProfileName {
    id: string;
    name: string;
}

/** A profile as anyone sees it before opening one */
export interface IListedProfile extends IProfileName {

    /** The host has reset its lock, so whoever opens it picks a new one */
    needsNewLock: boolean;
}

/** What a browser that has opened a profile keeps, to show who it is from then on */
export interface IOpenedProfile extends IProfileName {
    token: string;
}

export interface IProfileDecks extends IProfileName {
    decks: IDeckSummary[];
}

const MinuteMs = 60_000;
const DayMs = 24 * 60 * MinuteMs;

/** What a private server for a group of friends has room for. Its address may be found by others, so everything has an end. */
export const profileLimits = {
    profiles: 40,
    decks: 100,
    devices: 20,

    /** Characters of JSON. A deck of 80 cards with as many cut is about 15,000. */
    deckLength: 64_000,
    deckNameLength: 60,

    /** Tries at one profile's lock, right ones included: 1,320 locks are possible */
    lockTries: { count: 6, windowMs: 15 * MinuteMs },

    /** New profiles on the whole server */
    newProfiles: { count: 12, windowMs: 60 * MinuteMs },
};

/**
 * Profiles on a self-hosted server: a name, a picture lock and the player's Twin Suns decks, so that they can build on any
 * device. They hold only decks. Who sits where in a lobby or a game stays with the browser, as it does without a profile.
 */
export class Profiles {
    private readonly tries: SlidingWindowRateLimiter;
    private readonly created: SlidingWindowRateLimiter;

    public constructor(private readonly store: ProfileStore, private readonly clock: Pick<IScheduler, 'now'>) {
        this.tries = new SlidingWindowRateLimiter(profileLimits.lockTries.windowMs, clock);
        this.created = new SlidingWindowRateLimiter(profileLimits.newProfiles.windowMs, clock);
    }

    public async listAsync(): Promise<IListedProfile[]> {
        return (await this.store.getAllAsync()).map(({ id, name, lock }) => ({ id, name, needsNewLock: lock === null }));
    }

    public async createAsync(name: unknown, picks: unknown): Promise<IOpenedProfile> {
        const normalizedName = AnonymousUser.normalizeNickname(name);
        if (!normalizedName) {
            throw new ProfileRefusal(`A name has ${AnonymousUser.NicknameLength.min} to ${AnonymousUser.NicknameLength.max} letters, numbers or spaces, and is one friends can read.`);
        }
        const lock = await this.makeLockAsync(picks);

        // one at a time, so that two can't take the same name
        return await this.store.inTurnAsync('new profile', async () => {
            const profiles = await this.store.getAllAsync();
            if (profiles.some((profile) => profile.name.toLowerCase() === normalizedName.toLowerCase())) {
                throw new ProfileRefusal(`There is a profile called ${normalizedName} already. If it is yours, open it instead.`, 409);
            }
            if (profiles.length >= profileLimits.profiles) {
                throw new ProfileRefusal('This server has no room for another profile.', 409);
            }
            this.countTry(this.created, 'server', profileLimits.newProfiles.count, 'Many profiles were made just now.');

            const profile: IProfileRecord = { id: randomUUID(), name: normalizedName, createdAt: new Date(this.clock.now()).toISOString(), lock, devices: [], decks: [] };
            const opened = this.addDevice(profile);
            await this.store.saveAsync(profile);
            return opened;
        });
    }

    /** Opens a profile on a new device with its lock's cards; if the host has reset the lock, these become the new one */
    public async openAsync(profileId: string, picks: unknown): Promise<IOpenedProfile> {
        if (!await this.store.getAsync(profileId)) {
            throw new ProfileRefusal('That profile is gone.', 404);
        }
        // counted before the cards are checked, so that trying many at once gains nothing
        this.countTry(this.tries, profileId, profileLimits.lockTries.count, 'Too many tries.');

        return await this.changeAsync(profileId, async (profile) => {
            if (profile.lock === null) {
                profile.lock = await this.makeLockAsync(picks);
            } else if (!isLockPick(picks) || !await this.fitsAsync(picks, profile.lock)) {
                throw new ProfileRefusal('Those aren\'t the three cards, or not in that order.', 403);
            }
            return this.addDevice(profile);
        });
    }

    /** Whose device it is that has this token. Refuses one that isn't, or is no longer, a profile's. */
    public async authenticateAsync(token: unknown): Promise<IProfileRecord> {
        const [profileId, secret] = typeof token === 'string' ? token.split('.') : [];
        const profile = profileId && secret ? await this.store.getAsync(profileId) : null;
        const device = profile && this.deviceWith(profile, secret);
        if (!device) {
            throw new ProfileRefusal('Open your profile again to do that.', 401);
        }
        // to the day, which is enough to tell which devices are still used
        if (this.clock.now() - device.lastUsed > DayMs) {
            await this.changeAsync(profile.id, (latest) => {
                const latestDevice = this.deviceWith(latest, secret);
                if (latestDevice) {
                    latestDevice.lastUsed = this.clock.now();
                }
            });
        }
        return profile;
    }

    public async closeAsync(token: string): Promise<void> {
        const { id } = await this.authenticateAsync(token);
        await this.changeAsync(id, (profile) => {
            const device = this.deviceWith(profile, token.split('.')[1]);
            profile.devices = profile.devices.filter((other) => other !== device);
        });
    }

    public async changeLockAsync(profileId: string, picks: unknown): Promise<void> {
        const lock = await this.makeLockAsync(picks);
        await this.changeAsync(profileId, (profile) => {
            profile.lock = lock;
        });
    }

    /** Every profile's decks: friends see and may copy each other's */
    public async listDecksAsync(): Promise<IProfileDecks[]> {
        return (await this.store.getAllAsync()).map(({ id, name, decks }) => ({ id, name, decks }));
    }

    public async getDeckAsync(profileId: string, deckId: string): Promise<{ deck: unknown; version: number }> {
        // in turn, so that the deck and its version belong together
        return await this.store.inTurnAsync(profileId, async () => {
            const summary = (await this.store.getAsync(profileId))?.decks.find((deck) => deck.id === deckId);
            const deck = summary && await this.store.getDeckAsync(profileId, deckId);
            if (!deck) {
                throw new ProfileRefusal('That deck is gone.', 404);
            }
            return { deck, version: summary.version };
        });
    }

    /**
     * Saves a deck of a profile's, and returns its new version. `baseVersion` is the version the device had before its
     * changes, 0 for a new deck: if another device has saved since, nothing is saved, and the device sorts it out.
     */
    public async saveDeckAsync(profileId: string, deckId: string, deck: unknown, baseVersion: unknown): Promise<number> {
        const summary = this.summarize(deckId, deck);
        return await this.changeAsync(profileId, async (profile) => {
            const index = profile.decks.findIndex((saved) => saved.id === deckId);
            this.requireVersion(profile.decks[index], baseVersion);
            if (index === -1 && profile.decks.length >= profileLimits.decks) {
                throw new ProfileRefusal(`A profile holds ${profileLimits.decks} decks. Delete one first.`, 409);
            }

            const version = (profile.decks[index]?.version ?? 0) + 1;
            await this.store.saveDeckAsync(profileId, deckId, deck as object);
            profile.decks.splice(index === -1 ? profile.decks.length : index, 1, { ...summary, version });
            return version;
        });
    }

    public async deleteDeckAsync(profileId: string, deckId: string, baseVersion: unknown): Promise<void> {
        await this.changeAsync(profileId, (profile) => {
            const saved = profile.decks.find((deck) => deck.id === deckId);
            if (saved) {
                this.requireVersion(saved, baseVersion);
                profile.decks = profile.decks.filter((deck) => deck !== saved);
            }
        });
        // after the list no longer has it, so that the list never names a deck that isn't there
        await this.store.inTurnAsync(profileId, async () => {
            const profile = await this.store.getAsync(profileId);
            if (profile && ProfileStore.isDeckId(deckId) && !profile.decks.some((deck) => deck.id === deckId)) {
                await this.store.deleteDeckAsync(profileId, deckId);
            }
        });
    }

    private requireVersion(saved: IDeckSummary | undefined, baseVersion: unknown): void {
        if (baseVersion !== (saved?.version ?? 0)) {
            throw new ProfileRefusal('This deck was changed on another device.', 409);
        }
    }

    /** What the lists show of a deck, read from the deck itself. Refuses anything that isn't one, or is too large. */
    private summarize(deckId: string, deck: unknown): Omit<IDeckSummary, 'version'> {
        const { id, name, updatedAt, decklist, isReady } = (deck ?? {}) as Record<string, unknown>;
        if (!ProfileStore.isDeckId(deckId) || id !== deckId || typeof name !== 'string' || !Number.isFinite(updatedAt) || typeof decklist !== 'object' || decklist === null) {
            throw new ProfileRefusal('Not a deck');
        }
        if (JSON.stringify(deck).length > profileLimits.deckLength) {
            throw new ProfileRefusal('This deck is too large to save.', 413);
        }

        const list = decklist as Record<string, unknown>;
        const printingOf = (entry: unknown): string | null => {
            const printing = (entry as Record<string, unknown> | null)?.id;
            return typeof printing === 'string' && (/^\w{1,12}$/).test(printing) ? printing : null;
        };
        const countOf = (entry: unknown) => Number((entry as Record<string, unknown> | null)?.count) || 0;
        return {
            id: deckId,
            name: name.slice(0, profileLimits.deckNameLength),
            updatedAt: updatedAt as number,
            leaders: [printingOf(list.leader), printingOf(list.secondleader)].filter((leader) => leader !== null),
            base: printingOf(list.base),
            cardCount: Array.isArray(list.deck) ? list.deck.reduce<number>((sum, entry) => sum + countOf(entry), 0) : 0,
            isReady: isReady === true,
        };
    }

    /** Changes the profile as it is on the disk now, after any other change to it */
    private async changeAsync<TResult>(profileId: string, change: (profile: IProfileRecord) => Promise<TResult> | TResult): Promise<TResult> {
        return await this.store.inTurnAsync(profileId, async () => {
            const profile = await this.store.getAsync(profileId);
            if (!profile) {
                throw new ProfileRefusal('That profile is gone.', 404);
            }
            const result = await change(profile);
            await this.store.saveAsync(profile);
            return result;
        });
    }

    private countTry(limiter: SlidingWindowRateLimiter, key: string, count: number, message: string): void {
        const waitMs = limiter.msUntilAllowed(key, count);
        if (waitMs > 0) {
            const minutes = Math.ceil(waitMs / MinuteMs);
            throw new ProfileRefusal(`${message} Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, 429);
        }
        limiter.record(key);
    }

    /** Signs a device in, forgetting the one unused for longest if there are too many */
    private addDevice(profile: IProfileRecord): IOpenedProfile {
        const secret = randomBytes(32).toString('base64url');
        const latest = [...profile.devices].sort((a, b) => b.lastUsed - a.lastUsed).slice(0, profileLimits.devices - 1);
        profile.devices = [...latest, { tokenHash: this.hashToken(secret), lastUsed: this.clock.now() }];
        return { id: profile.id, name: profile.name, token: `${profile.id}.${secret}` };
    }

    private deviceWith(profile: IProfileRecord, secret: string): IProfileDevice | undefined {
        const hash = Buffer.from(this.hashToken(secret));
        return profile.devices.find((device) => {
            const deviceHash = Buffer.from(device.tokenHash);
            return deviceHash.length === hash.length && timingSafeEqual(deviceHash, hash);
        });
    }

    private hashToken(secret: string): string {
        return createHash('sha256').update(secret)
            .digest('hex');
    }

    private async makeLockAsync(picks: unknown): Promise<IProfileLock> {
        if (!isLockPick(picks)) {
            throw new ProfileRefusal('Pick three different cards.');
        }
        const salt = randomBytes(16).toString('hex');
        return { salt, hash: (await scryptAsync(picks.join(), salt, 32)).toString('hex') };
    }

    private async fitsAsync(picks: string[], lock: IProfileLock): Promise<boolean> {
        const hash = await scryptAsync(picks.join(), lock.salt, 32);
        return timingSafeEqual(hash, Buffer.from(lock.hash, 'hex'));
    }
}
