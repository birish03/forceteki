/**
 * The rules the card art tool follows, kept apart from its downloads and image work so a spec can check them (the
 * Twin Suns fork's roadmap, Phase 6b.2, step 2). No dependencies.
 *
 * An alternate art's images are named as Karabast names a printing's images on its own image server, with the art's
 * id (its printing's `cardUid`) in place of the card number, so the client builds a link to either the same way
 * (`s3CardImageURL` in forceteki-client):
 * - a card with one side: `<id>.webp`;
 * - a leader: `<id>-base.webp` for its leader side (landscape, the art's front) and `<id>.webp` for its unit side
 *   (portrait, the art's back);
 * - a leader with two landscape sides: `<id>-base.webp` (front) and `<id>-base2.webp` (back).
 *
 * Each image comes in two formats, also as Karabast's:
 * - `standard`: the whole card, scaled so its longer side is 400 px;
 * - `truncated`: for a portrait image only, what a card in play shows: the top 255 px and bottom 32 px of the
 *   standard image, joined and scaled so the longer side is 180 px.
 */

/** Bumped when the images are made differently, so browsers holding the old ones load the new ones */
const imageVersion = 'v1';

/** Where the server serves the images (Caddy, on the play site) */
const imageRoot = `/card-art/${imageVersion}`;

/** Karabast's image sizes (forceteki-client images-scripts/process_cards.py) */
const imageSizes = Object.freeze({
    standardMaxSide: 400,
    truncatedMaxSide: 180,
    truncatedTop: 255,
    truncatedBottom: 32,
    webpQuality: 90,
});

/** The two image formats, as folder names */
const ImageFormat = Object.freeze({
    Standard: 'standard',
    Truncated: 'truncated',
});

/**
 * @typedef {Object} IArtFace one image of an art
 * @property {string} file its file name without extension, the same in every format
 * @property {string} url the image's link on the official image server
 * @property {boolean} portrait whether it is upright, and so also gets a truncated image
 */

/**
 * The images an art needs, named as Karabast names a printing's.
 * @param {import('./build-variant-map').IVariantArt} art
 * @returns {IArtFace[]}
 */
function facesOf(art) {
    if (!art.back) {
        return [{ file: art.id, url: art.front, portrait: !art.horizontal }];
    }
    if (art.backHorizontal) {
        return [
            { file: `${art.id}-base`, url: art.front, portrait: false },
            { file: `${art.id}-base2`, url: art.back, portrait: false },
        ];
    }
    return [
        { file: `${art.id}-base`, url: art.front, portrait: !art.horizontal },
        { file: art.id, url: art.back, portrait: true },
    ];
}

/**
 * The image files a face needs, as paths relative to the images' version folder: `standard/<file>.webp`, and
 * `truncated/<file>.webp` when it is upright.
 * @param {IArtFace} face
 * @returns {string[]}
 */
function imageFilesOf(face) {
    const formats = face.portrait ? [ImageFormat.Standard, ImageFormat.Truncated] : [ImageFormat.Standard];
    return formats.map((format) => `${format}/${face.file}.webp`);
}

/**
 * @typedef {Object} ICatalogueArt an art the server has every image of
 * @property {string} id the art's id: the name its images go by
 * @property {string} family one of the variant map's art families (hyperspace, showcase, prestige, weeklyPlay, promo)
 * @property {string} variantType the printing's variant type, without "Foil" ("Hyperspace", "PQ Champion", ...)
 *
 * @typedef {Object} ICardArtCatalogue what the engine reads to offer alternate arts
 * @property {string} imageRoot where the images are served: `<imageRoot>/<format>/<file>.webp`
 * @property {string} generatedAt when the catalogue was written (ISO 8601)
 * @property {Record<string, ICatalogueArt[]>} cards each card's arts, by the engine's card id
 */

/**
 * The catalogue of the arts the server has every image of.
 * @param {import('./build-variant-map').IVariantMap} variantMap
 * @param {(imageFile: string) => boolean} hasImage whether an image file (as {@link imageFilesOf} names it) is there
 * @returns {ICardArtCatalogue}
 */
function buildCatalogue(variantMap, hasImage) {
    /** @type {Record<string, ICatalogueArt[]>} */
    const cards = {};
    const hasEveryImage = (art) => facesOf(art).flatMap(imageFilesOf)
        .every(hasImage);
    for (const [cardId, card] of Object.entries(variantMap.cards)) {
        const arts = card.arts
            .filter(hasEveryImage)
            .map((art) => ({ id: art.id, family: art.family, variantType: art.variantType }));
        if (arts.length > 0) {
            cards[cardId] = arts;
        }
    }
    return { imageRoot, generatedAt: new Date().toISOString(), cards };
}

module.exports = { ImageFormat, buildCatalogue, facesOf, imageFilesOf, imageRoot, imageSizes, imageVersion };
