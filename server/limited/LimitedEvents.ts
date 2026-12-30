import { v4 as uuid } from 'uuid';
import { Randomness } from '../game/core/Randomness';
import type { IScheduler } from '../utils/IScheduler';
import type { CardArtCatalogue, CardArtChoice } from '../utils/cardArt/CardArtCatalogue';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import type { LimitedCardCatalogue } from './LimitedCards';
import type { ILimitedEventState, ILimitedGames, ILimitedPerson, LimitedKind } from './LimitedTable';
import { LimitedRefusal, LimitedTable } from './LimitedTable';

/** How long an event is kept after anyone at its table last used it */
const eventLifetimeMs = 24 * 60 * 60 * 1000;

/** The most events kept: past it, the one unused the longest goes */
const maxEvents = 200;

interface IKeptTable {
    table: LimitedTable;
    lastUsed: number;
}

/**
 * Everyone's Sealed events and drafts. Each person sits at one table at a time. They are kept in memory: a restart of the
 * server ends them all.
 */
export class LimitedEvents {
    /** By the table's id */
    private readonly tables = new Map<string, IKeptTable>();

    /** The table each person sits at */
    private readonly tableIds = new Map<string, string>();

    /** @param games the games people are in, for the others at their table to see */
    public constructor(
        private readonly catalogue: LimitedCardCatalogue,
        private readonly arts: CardArtCatalogue,
        private readonly scheduler: Pick<IScheduler, 'now'>,
        private readonly games: ILimitedGames
    ) {}

    /** Opens a table with this person at it, for others to join, in place of the one they were at */
    public async openTableAsync(person: ILimitedPerson, kind: LimitedKind, set: SwuSetId, seed: string = uuid()): Promise<LimitedTable> {
        const setCards = await this.catalogue.getSetAsync(set);
        const table = new LimitedTable({
            kind,
            set,
            setCards,
            arts: this.arts,
            randomness: new Randomness(seed),
            now: () => this.scheduler.now(),
            games: this.games,
        }, person);
        this.leave(person.id);
        this.dropOldTables();
        this.tables.set(table.id, { table, lastUsed: this.scheduler.now() });
        this.tableIds.set(person.id, table.id);
        return table;
    }

    /** Seats the person at the table they were invited to, in place of the one they were at */
    public join(person: ILimitedPerson, tableId: string): void {
        if (this.find(person.id)?.id === tableId) {
            return;
        }
        const table = this.tables.get(tableId)?.table;
        if (!table) {
            throw new LimitedRefusal('That table is gone. Ask for a new invite link, or open your own.', 404);
        }
        table.join(person);
        this.leave(person.id);
        this.tableIds.set(person.id, tableId);
    }

    /** Takes the person from the table they are at, if any, and lets go of it once nobody is left there */
    public leave(userId: string): void {
        const tableId = this.tableIds.get(userId);
        const table = this.tables.get(tableId)?.table;
        this.tableIds.delete(userId);
        table?.leave(userId);
        if (table?.peopleIds.length === 0) {
            this.tables.delete(tableId);
        }
    }

    /** The person's table, which has to be the one asked for */
    public get(userId: string, eventId: unknown): LimitedTable {
        const table = this.find(userId);
        if (!table || table.id !== eventId) {
            throw new LimitedRefusal('That event is over. Start a new one.', 404);
        }
        return table;
    }

    /** The person's table as they are sent it, or null if they are at none */
    public getState(userId: string): ILimitedEventState | null {
        return this.find(userId)?.stateFor(userId) ?? null;
    }

    /** Notes which art the person has their cards in, for the table they are at */
    public setCardArt(userId: string, cardArt: CardArtChoice | undefined): void {
        this.tables.get(this.tableIds.get(userId))?.table.setCardArt(userId, cardArt);
    }

    /** The person's table, if it is not too old; finding it keeps it, and shows the others that they are here */
    private find(userId: string): LimitedTable | null {
        const kept = this.tables.get(this.tableIds.get(userId));
        if (!kept) {
            return null;
        }
        const now = this.scheduler.now();
        if (now - kept.lastUsed > eventLifetimeMs) {
            this.drop(kept.table);
            return null;
        }
        kept.lastUsed = now;
        kept.table.see(userId);
        return kept.table;
    }

    private drop(table: LimitedTable): void {
        this.tables.delete(table.id);
        table.peopleIds.forEach((userId) => this.tableIds.delete(userId));
    }

    /** Lets go of the tables nobody has used for a day, and makes room for one more */
    private dropOldTables(): void {
        const now = this.scheduler.now();
        const byLastUse = [...this.tables.values()].sort((a, b) => a.lastUsed - b.lastUsed);
        byLastUse.forEach(({ table, lastUsed }, index) => {
            if (now - lastUsed > eventLifetimeMs || byLastUse.length - index >= maxEvents) {
                this.drop(table);
            }
        });
    }
}
