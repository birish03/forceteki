import fs from 'fs';
import os from 'os';
import path from 'path';
import type { IDeckBuilderCard, IDeckBuilderCardList } from '../../../../server/utils/deck/DeckBuilderCardList';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';

/** The card list the client's deck builder (the Twin Suns fork's `/DeckBuilder` page) shows, searches and checks decks with. */
describe('Deck builder card list', function () {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-builder-'));
    const catalogueFile = path.join(folder, 'catalogue.json');
    const lukeSkywalkerId = '2579145458';
    fs.writeFileSync(catalogueFile, JSON.stringify({
        imageRoot: '/card-art/v1',
        cards: { [lukeSkywalkerId]: [{ id: '1001', family: 'showcase', variantType: 'Showcase' }] },
    }));

    afterAll(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    const cardNamed = (list: IDeckBuilderCardList, title: string, subtitle?: string): IDeckBuilderCard =>
        list.cards.find((card) => card.title === title && card.subtitle === subtitle);

    serverIntegration(function (contextRef) {
        const getListAsync = async (): Promise<IDeckBuilderCardList> => {
            const response = await contextRef.harness.api.get('/api/deck-builder/cards');
            expect(response.status).toBe(200);
            return response.body;
        };

        it('has what is printed on a card, where it is in its sets, and the alternate arts the server has', async function () {
            const list = await getListAsync();

            expect(list.artRoot).toBe('/card-art/v1');
            const luke = cardNamed(list, 'Luke Skywalker', 'Faithful Friend');
            expect(luke).toEqual(jasmine.objectContaining({
                id: lukeSkywalkerId,
                type: 'leader',
                aspects: jasmine.arrayWithExactContents(['vigilance', 'heroism']),
                cost: 6,
                power: 4,
                hp: 7,
                setCodes: [{ set: 'SOR', number: 5 }],
                arts: [{ id: '1001', family: 'showcase', variantType: 'Showcase' }],
            }));
            expect(luke.text).toContain('Give a Shield token');
            expect(luke.text).toContain('Epic Action');
            expect(cardNamed(list, 'Darth Vader', 'Dark Lord of the Sith').arts).toEqual([]);
        });

        it('has only cards a deck can hold, each once, in sets it lists', async function () {
            const list = await getListAsync();

            expect(new Set(list.cards.map((card) => card.type))).toEqual(new Set(['unit', 'event', 'upgrade', 'leader', 'base']));
            expect(new Set(list.cards.map((card) => card.id)).size).toBe(list.cards.length);
            const listedSets = list.sets.map((set) => set.code);
            expect(list.cards.filter((card) => !card.setCodes.length || card.setCodes.some((setCode) => !listedSets.includes(setCode.set)))).toEqual([]);
        });

        it('gives the Twin Suns deck rules, and the cards that change them', async function () {
            const list = await getListAsync();

            expect(list.minDeckSize).toBe(80);
            expect(list.maxCardCopies).toBe(1);
            expect(cardNamed(list, 'Swarming Vulture Droid').maxCopies).toBe(15);
            expect(cardNamed(list, 'Data Vault').deckSizeModifier).toBe(10);
            expect(cardNamed(list, 'Thermal Oscillator').deckSizeModifier).toBe(-5);
        });
    }, { config: { cardArtCataloguePath: catalogueFile } });
});
