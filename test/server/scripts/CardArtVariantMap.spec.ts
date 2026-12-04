import { ArtFamily, buildVariantMap } from '../../../selfhost/card-art-tool/build-variant-map';

/** The alternate-art map the self-hosted server's deploy builds (selfhost/card-art-tool), from API records built here */
describe('Card art variant map', function() {
    interface IPrintingOptions {
        apiId: number;
        uid: string;
        set: string;
        number: number;
        types?: string[];
        title?: string;
        subtitle?: string;
        variantOf?: number;
        reprintOf?: number;
        back?: boolean;
        horizontal?: boolean;
        backHorizontal?: boolean;
    }

    /** One printing as the card API returns it, with only the fields the map reads */
    const printing = (options: IPrintingOptions) => ({
        id: options.apiId,
        attributes: {
            title: options.title ?? 'Wampa',
            subtitle: options.subtitle ?? null,
            cardId: options.uid,
            cardUid: options.uid,
            cardNumber: options.number,
            expansion: { data: { attributes: { code: options.set } } },
            variantTypes: { data: (options.types ?? ['Standard']).map((name) => ({ attributes: { name } })) },
            variantOf: { data: options.variantOf ? { id: options.variantOf } : null },
            reprintOf: { data: options.reprintOf ? { id: options.reprintOf } : null },
            artFront: { data: { attributes: { url: `https://cdn.starwarsunlimited.com//${options.uid}.png` } } },
            artBack: { data: options.back ? { attributes: { url: `https://cdn.starwarsunlimited.com//${options.uid}-back.png` } } : null },
            artFrontHorizontal: options.horizontal ?? false,
            artBackHorizontal: options.backHorizontal ?? null,
        },
    });

    const wampa = printing({ apiId: 1, uid: '1000', set: 'SOR', number: 173 });

    it('keeps one Hyperspace art, the non-foil printing, and leaves out the standard foil', function() {
        const { map } = buildVariantMap([
            wampa,
            printing({ apiId: 2, uid: '1001', set: 'SOR', number: 400, types: ['Hyperspace Foil'], variantOf: 1 }),
            printing({ apiId: 3, uid: '1002', set: 'SOR', number: 300, types: ['Hyperspace'], variantOf: 1 }),
            printing({ apiId: 4, uid: '1003', set: 'SOR', number: 173, types: ['Standard Foil'], variantOf: 1 }),
        ]);

        expect(map.cards['1000']).toEqual({
            title: 'Wampa',
            subtitle: null,
            set: 'SOR',
            number: 173,
            arts: [{
                id: '1002',
                family: ArtFamily.Hyperspace,
                variantType: 'Hyperspace',
                set: 'SOR',
                number: 300,
                front: 'https://cdn.starwarsunlimited.com//1002.png',
                back: null,
                horizontal: false,
                backHorizontal: false,
            }],
        });
    });

    it('keeps the Standard Prestige of the three Prestige printings, which share one art', function() {
        const { map } = buildVariantMap([
            wampa,
            printing({ apiId: 2, uid: '1001', set: 'SOR', number: 897, types: ['Serialized Prestige'], variantOf: 1 }),
            printing({ apiId: 3, uid: '1002', set: 'SOR', number: 849, types: ['Foil Prestige'], variantOf: 1 }),
            printing({ apiId: 4, uid: '1003', set: 'SOR', number: 801, types: ['Standard Prestige'], variantOf: 1 }),
        ]);

        expect(map.cards['1000'].arts.map((art) => [art.id, art.family])).toEqual([['1003', ArtFamily.Prestige]]);
    });

    it('follows a promo set\'s reprint back to its card, and keeps a promo that was only printed as a foil', function() {
        const { map } = buildVariantMap([
            wampa,
            printing({ apiId: 2, uid: '2000', set: 'P25', number: 12, types: ['Weekly Play Foil'], reprintOf: 1 }),
            printing({ apiId: 3, uid: '2001', set: 'P25', number: 40, types: ['PQ Champion'], reprintOf: 1 }),
            printing({ apiId: 4, uid: '2002', set: 'P25', number: 41, types: [], reprintOf: 1 }),
            printing({ apiId: 5, uid: '2003', set: 'SOR', number: 300, types: ['Hyperspace'], variantOf: 1 }),
        ]);

        expect(map.cards['1000'].arts.map((art) => [art.id, art.family, art.variantType])).toEqual([
            ['2003', ArtFamily.Hyperspace, 'Hyperspace'],
            ['2000', ArtFamily.WeeklyPlay, 'Weekly Play'],
            ['2001', ArtFamily.Promo, 'PQ Champion'],
            ['2002', ArtFamily.Promo, 'Promo'],
        ]);
    });

    it('keeps the first printing of an art that was printed again, whatever order the API lists them in', function() {
        const printings = [
            wampa,
            printing({ apiId: 2, uid: '1001', set: 'SOR', number: 300, types: ['Hyperspace'], variantOf: 1 }),
            printing({ apiId: 3, uid: '1002', set: 'P25', number: 123, types: ['SQ Prize Wall'], reprintOf: 1 }),
            printing({ apiId: 8, uid: '1008', set: 'IC27', number: 205, reprintOf: 1 }),
            printing({ apiId: 9, uid: '1009', set: 'IC27', number: 370, types: ['Hyperspace'], variantOf: 8 }),
            printing({ apiId: 10, uid: '1010', set: 'P26', number: 41, types: ['SQ Prize Wall'], reprintOf: 1 }),
        ];

        for (const listed of [printings, [...printings].reverse()]) {
            expect(buildVariantMap(listed).map.cards['1000'].arts.map((art) => art.id)).toEqual(['1001', '1002']);
        }
    });

    it('follows a variant of a promo reprint back to the card, and keeps a leader\'s back side and landscape art', function() {
        const luke = printing({ apiId: 1, uid: '3000', set: 'SOR', number: 5, title: 'Luke Skywalker', subtitle: 'Faithful Friend', back: true, horizontal: true });
        const { map } = buildVariantMap([
            luke,
            printing({ apiId: 2, uid: '3001', set: 'P25', number: 73, types: ['Showcase'], reprintOf: 1, back: true, horizontal: true }),
            printing({ apiId: 3, uid: '3002', set: 'P25', number: 74, types: ['Showcase Foil'], variantOf: 2, back: true, horizontal: true }),
        ]);

        expect(map.cards['3000'].arts).toEqual([jasmine.objectContaining({
            id: '3001',
            family: ArtFamily.Showcase,
            back: 'https://cdn.starwarsunlimited.com//3001-back.png',
            horizontal: true,
            backHorizontal: false,
        })]);
    });

    it('records a leader whose two sides are both landscape', function() {
        const { map } = buildVariantMap([
            printing({ apiId: 1, uid: '7000', set: 'TWI', number: 17, back: true, horizontal: true, backHorizontal: true }),
            printing({ apiId: 2, uid: '7001', set: 'TWI', number: 280, types: ['Hyperspace'], variantOf: 1, back: true, horizontal: true, backHorizontal: true }),
        ]);

        expect(map.cards['7000'].arts).toEqual([jasmine.objectContaining({ id: '7001', horizontal: true, backHorizontal: true })]);
    });

    it('leaves out a card that has only its own art', function() {
        const { map } = buildVariantMap([
            wampa,
            printing({ apiId: 2, uid: '1001', set: 'SHD', number: 90, types: ['Standard'], reprintOf: 1 }),
        ]);

        expect(map.cards).toEqual({});
    });

    describe('with the engine\'s card list', function() {
        it('files a card printed again as a new card under the engine\'s card of the same name', function() {
            const { map, skipped } = buildVariantMap([
                wampa,
                printing({ apiId: 2, uid: '1001', set: 'SOR', number: 300, types: ['Hyperspace'], variantOf: 1 }),
                printing({ apiId: 3, uid: '4000', set: 'HMW', number: 60 }),
                printing({ apiId: 4, uid: '4001', set: 'HMW', number: 330, types: ['Hyperspace'], variantOf: 3 }),
            ], [{ id: '1000', title: 'Wampa' }]);

            expect(Object.keys(map.cards)).toEqual(['1000']);
            expect(map.cards['1000'].set).toBe('SOR');
            expect(map.cards['1000'].arts.map((art) => art.id)).toEqual(['4001', '1001']);
            expect(skipped).toBe(0);
        });

        it('matches names whatever quote marks they use', function() {
            const { map } = buildVariantMap([
                printing({ apiId: 1, uid: '5000', set: 'TWI', number: 30, title: 'Benthic “Two Tubes”', subtitle: 'Partisan Lieutenant' }),
                printing({ apiId: 2, uid: '5001', set: 'TWI', number: 300, types: ['Hyperspace'], variantOf: 1 }),
            ], [{ id: '9000', title: 'Benthic "Two Tubes"', subtitle: 'Partisan Lieutenant' }]);

            expect(map.cards['9000'].arts.map((art) => art.id)).toEqual(['5001']);
        });

        it('leaves out the arts of a card the engine does not have', function() {
            const { map, skipped } = buildVariantMap([
                printing({ apiId: 1, uid: '6000', set: 'C25', number: 2, title: 'BB-8' }),
                printing({ apiId: 2, uid: '6001', set: 'C25', number: 3, types: ['Showcase'], variantOf: 1 }),
            ], [{ id: '1000', title: 'Wampa' }]);

            expect(map.cards).toEqual({});
            expect(skipped).toBe(1);
        });
    });
});
