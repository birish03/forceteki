/**
 * A catalogue of alternate card arts, as the self-hosted server's deploy writes it (`selfhost/card-art-tool`), for the
 * cards the card art specs and the board captures use. The ids are the real ones, so a client test of a capture can
 * check the links it builds against the images the server has.
 */
export const boardCardArtCatalogue = {
    imageRoot: '/card-art/v1',
    generatedAt: '2026-12-04T00:00:00.000Z',
    cards: {
        // Wampa
        6577517407: [{ id: '0635185029', family: 'hyperspace', variantType: 'Hyperspace' }],
        // Battlefield Marine
        4317911650: [
            { id: '8872086850', family: 'hyperspace', variantType: 'Hyperspace' },
            { id: '5087702976', family: 'weeklyPlay', variantType: 'Weekly Play' },
        ],
        // TIE/ln Fighter
        5562575456: [{ id: '9510651427', family: 'hyperspace', variantType: 'Hyperspace' }],
        // Leia Organa, Alliance General
        6514927936: [
            { id: '1244433862', family: 'hyperspace', variantType: 'Hyperspace' },
            { id: '6481531634', family: 'showcase', variantType: 'Showcase' },
        ],
        // Nevarro City
        5662039114: [{ id: '3795981604', family: 'hyperspace', variantType: 'Hyperspace' }],
        // Open Fire
        8148673131: [{ id: '4717353445', family: 'hyperspace', variantType: 'Hyperspace' }],
        // Resupply
        2703877689: [
            { id: '4044247541', family: 'hyperspace', variantType: 'Hyperspace' },
            { id: '9202866888', family: 'weeklyPlay', variantType: 'Weekly Play' },
        ],
        // the Experience token: the first two of its Hyperspace arts
        2007868442: [
            { id: '9570161491', family: 'hyperspace', variantType: 'Hyperspace' },
            { id: '6987681695', family: 'hyperspace', variantType: 'Hyperspace' },
        ],
        // the Shield token: the first two of its Hyperspace arts
        8752877738: [
            { id: '7622451789', family: 'hyperspace', variantType: 'Hyperspace' },
            { id: '0756633128', family: 'hyperspace', variantType: 'Hyperspace' },
        ],
    },
};

/** Where the fixture's images are, as a card with one of its arts sends it */
export const boardCardArtRoot = boardCardArtCatalogue.imageRoot;
