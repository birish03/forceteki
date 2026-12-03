import { parseCosmeticsCatalogue, syncCosmeticsCatalogueAsync } from '../../../../server/utils/cosmetics/CosmeticsCatalogue';
import { RegisteredCosmeticType } from '../../../../server/utils/cosmetics/CosmeticsInterfaces';
import { FakeDynamoDbService } from '../../../helpers/server/FakeDynamoDbService';

/**
 * A self-hosted server's own card backs and backgrounds: the catalogue `deploy.sh` writes from `selfhost/cosmetics/`, and
 * how the stack's database step makes the stored cosmetics match it (the Twin Suns fork's roadmap, Phase 6b.1).
 */
describe('Self-hosted cosmetics catalogue', function () {
    const blackSleeves = { id: 'cardback-black-sleeves', title: 'Black Sleeves', type: RegisteredCosmeticType.Cardback, path: '/cosmetics/cardbacks/black-sleeves.0a1b2c3d.webp' };
    const chimera = { id: 'background-chimera-playmat', title: 'Chimera Playmat', type: RegisteredCosmeticType.Background, path: '/cosmetics/backgrounds/chimera-playmat.4e5f6a7b.webp' };

    describe('reading', function () {
        it('takes each cosmetic\'s id, title, type and image path', function () {
            expect(parseCosmeticsCatalogue({ cosmetics: [blackSleeves, chimera] })).toEqual([blackSleeves, chimera]);
        });

        it('refuses a catalogue with an unknown type, a missing field, an id that is not a slug, or two cosmetics with one id', function () {
            const refused = [
                { cosmetics: [{ ...blackSleeves, type: 'playmat' }] },
                { cosmetics: [{ id: blackSleeves.id, title: blackSleeves.title, type: blackSleeves.type }] },
                { cosmetics: [{ ...blackSleeves, id: 'Black Sleeves' }] },
                { cosmetics: [blackSleeves, { ...chimera, id: blackSleeves.id }] },
                [blackSleeves],
            ];

            for (const catalogue of refused) {
                expect(() => parseCosmeticsCatalogue(catalogue)).withContext(JSON.stringify(catalogue))
                    .toThrowError(/Not a cosmetics catalogue/);
            }
        });
    });

    describe('loading into the database', function () {
        it('saves every cosmetic in the catalogue and removes the ones no longer in it', async function () {
            const db = new FakeDynamoDbService();
            const removed = { ...chimera, id: 'background-removed-playmat', title: 'Removed Playmat' };
            await db.saveCosmeticAsync(removed);
            await db.saveCosmeticAsync({ ...blackSleeves, title: 'Old title' });

            const result = await syncCosmeticsCatalogueAsync(db, [blackSleeves, chimera]);

            expect(result).toEqual({ saved: 2, deleted: 1 });
            expect((await db.getCosmeticsAsync()).sort((a, b) => a.id.localeCompare(b.id))).toEqual([chimera, blackSleeves]);
        });

        it('removes every stored cosmetic for an empty catalogue', async function () {
            const db = new FakeDynamoDbService();
            await db.saveCosmeticAsync(blackSleeves);

            await syncCosmeticsCatalogueAsync(db, []);

            expect(await db.getCosmeticsAsync()).toEqual([]);
        });
    });
});
