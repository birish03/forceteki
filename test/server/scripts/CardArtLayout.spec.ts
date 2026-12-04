import { ImageFormat, buildCatalogue, facesOf, imageFilesOf, imageRoot } from '../../../selfhost/card-art-tool/card-art-layout';

/**
 * How the self-hosted server's alternate-art images are named, and which arts its catalogue offers
 * (selfhost/card-art-tool). The names follow Karabast's own card images, so the client builds a link either way.
 */
describe('Card art layout', function() {
    const art = (options: { id: string; horizontal?: boolean; back?: boolean; backHorizontal?: boolean }) => ({
        id: options.id,
        family: 'hyperspace',
        variantType: 'Hyperspace',
        set: 'SOR',
        number: 300,
        front: `https://cdn.starwarsunlimited.com//${options.id}.png`,
        back: options.back ? `https://cdn.starwarsunlimited.com//${options.id}-back.png` : null,
        horizontal: options.horizontal ?? false,
        backHorizontal: options.backHorizontal ?? false,
    });

    describe('the images of an art', function() {
        it('are one upright image for a card with one side, in both formats', function() {
            const faces = facesOf(art({ id: '1002' }));

            expect(faces).toEqual([{ file: '1002', url: 'https://cdn.starwarsunlimited.com//1002.png', portrait: true }]);
            expect(imageFilesOf(faces[0])).toEqual([`${ImageFormat.Standard}/1002.webp`, `${ImageFormat.Truncated}/1002.webp`]);
        });

        it('are one landscape image for a base, with no truncated image', function() {
            const faces = facesOf(art({ id: '2000', horizontal: true }));

            expect(faces).toEqual([jasmine.objectContaining({ file: '2000', portrait: false })]);
            expect(imageFilesOf(faces[0])).toEqual([`${ImageFormat.Standard}/2000.webp`]);
        });

        it('are the leader side as "-base" from the front, and the unit side from the back, for a leader', function() {
            expect(facesOf(art({ id: '3001', horizontal: true, back: true }))).toEqual([
                { file: '3001-base', url: 'https://cdn.starwarsunlimited.com//3001.png', portrait: false },
                { file: '3001', url: 'https://cdn.starwarsunlimited.com//3001-back.png', portrait: true },
            ]);
        });

        it('are "-base" and "-base2" for a leader with two landscape sides', function() {
            expect(facesOf(art({ id: '7001', horizontal: true, back: true, backHorizontal: true }))).toEqual([
                { file: '7001-base', url: 'https://cdn.starwarsunlimited.com//7001.png', portrait: false },
                { file: '7001-base2', url: 'https://cdn.starwarsunlimited.com//7001-back.png', portrait: false },
            ]);
        });
    });

    describe('the catalogue', function() {
        const variantMap = {
            generatedAt: '2026-12-04T00:00:00.000Z',
            cards: {
                1000: { title: 'Wampa', subtitle: null, set: 'SOR', number: 173, arts: [art({ id: '1002' }), { ...art({ id: '1003' }), family: 'promo', variantType: 'PQ Champion' }] },
                3000: { title: 'Luke Skywalker', subtitle: 'Faithful Friend', set: 'SOR', number: 5, arts: [art({ id: '3001', horizontal: true, back: true })] },
            },
        };

        it('offers each art the server has every image of, by the engine\'s card id', function() {
            const catalogue = buildCatalogue(variantMap, () => true);

            expect(catalogue.imageRoot).toBe(imageRoot);
            expect(catalogue.cards).toEqual({
                1000: [
                    { id: '1002', family: 'hyperspace', variantType: 'Hyperspace' },
                    { id: '1003', family: 'promo', variantType: 'PQ Champion' },
                ],
                3000: [{ id: '3001', family: 'hyperspace', variantType: 'Hyperspace' }],
            });
        });

        it('leaves out an art with an image missing, and a card left with none', function() {
            const missing = new Set(['truncated/1003.webp', 'standard/3001.webp']);
            const catalogue = buildCatalogue(variantMap, (imageFile) => !missing.has(imageFile));

            expect(catalogue.cards).toEqual({ 1000: [{ id: '1002', family: 'hyperspace', variantType: 'Hyperspace' }] });
        });
    });
});
