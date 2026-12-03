import fs from 'fs';
import { z } from 'zod';
import type { DynamoDBService } from '../../services/DynamoDBService';
import { getDynamoDbServiceAsync } from '../../services/DynamoDBService';
import { type ICosmeticEntity, RegisteredCosmeticType } from './CosmeticsInterfaces';

/**
 * A self-hosted server's own card backs and table backgrounds (the Twin Suns fork's roadmap, Phase 6b.1).
 *
 * `selfhost/deploy.sh` turns the images in `selfhost/cosmetics/` into WebP files and writes this catalogue beside them
 * (`selfhost/cosmetics-tool/`). When the stack starts, its one-off database step makes the database's list of cosmetics
 * match the catalogue. From there the engine's own cosmetics code serves the list (`GET /api/cosmetics`) and resolves each
 * player's choice, exactly as for Karabast's.
 */
const CosmeticsCatalogueSchema = z.object({
    cosmetics: z.array(z.object({
        // made from the file name, so a player's choice survives a redeploy
        id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
        title: z.string().trim()
            .min(1)
            .max(100),
        type: z.enum(RegisteredCosmeticType),
        path: z.string().min(1)
            .max(500),
    })),
}).refine((catalogue) => new Set(catalogue.cosmetics.map((cosmetic) => cosmetic.id)).size === catalogue.cosmetics.length, {
    message: 'two cosmetics have the same id',
});

/** The parts of the database the catalogue is written with */
export type ICosmeticsStore = Pick<DynamoDBService, 'getCosmeticsAsync' | 'saveCosmeticAsync' | 'deleteCosmeticAsync'>;

/**
 * Reads a catalogue as `deploy.sh` writes it: `{ "cosmetics": [{ id, title, type, path }, ...] }`.
 * @throws Error naming what is wrong, if it isn't a catalogue
 */
export function parseCosmeticsCatalogue(catalogue: unknown): ICosmeticEntity[] {
    const parsed = CosmeticsCatalogueSchema.safeParse(catalogue);
    if (!parsed.success) {
        throw new Error(`Not a cosmetics catalogue: ${z.prettifyError(parsed.error)}`);
    }
    return parsed.data.cosmetics;
}

/**
 * Makes the stored cosmetics exactly the catalogue's: each of its cosmetics is saved (replacing one with the same id),
 * and every other stored cosmetic is deleted.
 */
export async function syncCosmeticsCatalogueAsync(store: ICosmeticsStore, catalogue: ICosmeticEntity[]): Promise<{ saved: number; deleted: number }> {
    const keptIds = new Set(catalogue.map((cosmetic) => cosmetic.id));
    const stale = (await store.getCosmeticsAsync()).filter((cosmetic) => !keptIds.has(cosmetic.id));

    await Promise.all(stale.map((cosmetic) => store.deleteCosmeticAsync(cosmetic.id)));
    await Promise.all(catalogue.map((cosmetic) => store.saveCosmeticAsync(cosmetic)));

    return { saved: catalogue.length, deleted: stale.length };
}

/**
 * The self-hosted stack's one-off database step (`selfhost/docker-compose.yml`, run in development mode against DynamoDB
 * Local): creates the engine's table if it isn't there, then, if a catalogue file exists at `cataloguePath`, makes the
 * stored cosmetics match it. Without a catalogue the stored cosmetics are left as they are.
 */
export async function initializeSelfHostedDatabaseAsync(cataloguePath?: string): Promise<void> {
    const dbService = await getDynamoDbServiceAsync();
    if (!dbService) {
        throw new Error('No database to initialize');
    }

    if (!cataloguePath || !fs.existsSync(cataloguePath)) {
        console.log(`No cosmetics catalogue at ${cataloguePath ?? '(not set)'}: the stored cosmetics are unchanged.`);
        return;
    }

    const catalogue = parseCosmeticsCatalogue(JSON.parse(fs.readFileSync(cataloguePath, 'utf8')));
    const { saved, deleted } = await syncCosmeticsCatalogueAsync(dbService, catalogue);
    console.log(`Cosmetics catalogue loaded: ${saved} cosmetics saved, ${deleted} removed.`);
}
