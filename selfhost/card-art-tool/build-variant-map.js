/**
 * Builds the alternate-art map for the self-hosted server: for each card the engine knows, the other arts it was
 * printed with (the Twin Suns fork's roadmap, Phase 6b.2, step 1). Kept apart from scripts/fetchdata.js, which skips
 * every variant, so that upstream merges stay cheap.
 *
 *   node build-variant-map.js <output file> [--cards <_cardMap.json>] [--from <folder>]
 *
 * - The card list comes from the official card API (admin.starwarsunlimited.com), the same source as `get-cards`.
 *   `--from` reads it instead from a folder of saved API pages (`*.json`, each the API's `{ data: [...] }`), for working
 *   offline.
 * - `--cards` is the engine's card list from `get-cards` (`test/json/_cardMap.json`). Given, each card's arts are filed
 *   under the engine's id for it, and a card the engine leaves out (a promo-only card, say) gets no entry. deploy.sh runs
 *   `get-cards` first.
 * - <output file> gets the map as JSON (see `IVariantMap` below), and a summary is printed.
 *
 * What counts as an alternate art:
 * - A printing is followed back to its original through `variantOf` (Hyperspace, Showcase, Prestige, foils, ...) and
 *   `reprintOf` (promo sets such as P25, whose cards point at the card they reprint). The map is keyed by the engine's
 *   card id (`cardId`, or `cardUid` when it has none), as in `_cardMap.json`.
 * - Printings are grouped into art families. A foil looks the same as its non-foil on screen, so "Hyperspace Foil" is
 *   the Hyperspace family, and the non-foil printing is the one kept. The three Prestige printings share one art in
 *   three frames (silver, gold, and gold with a serial number), so the plain "Standard Prestige" is the one kept.
 * - The Standard family (a standard foil, or a reprint in a later set) has the original's art, so it is left out.
 * - Organised-play promos are grouped by their variant type ("Weekly Play", "SQ Prize Wall", "PQ Champion", ...).
 *   Promos with no variant type are "Promo".
 *
 * The art links point at the official image server (cdn.starwarsunlimited.com). Step 2 turns them into the images the
 * server hosts.
 */
const fs = require('fs');
const path = require('path');

const apiUrl = 'https://admin.starwarsunlimited.com/api/cards';
const pageSize = 100;

/** The art families, as the map names them */
const ArtFamily = Object.freeze({
    Hyperspace: 'hyperspace',
    Showcase: 'showcase',
    Prestige: 'prestige',
    WeeklyPlay: 'weeklyPlay',
    Promo: 'promo',
});

/**
 * @typedef {Object} IVariantArt
 * @property {string} id the printing's `cardUid`: unique, where set and number are not (two promos can share both)
 * @property {string} family one of {@link ArtFamily}
 * @property {string} variantType the printing's variant type as the API names it, without "Foil" ("Hyperspace", "PQ Champion", ...)
 * @property {string} set the printing's set code
 * @property {number} number the printing's number in that set
 * @property {string} front the front art's link
 * @property {string | null} back the back art's link (leaders, and other two-sided cards), or null
 * @property {boolean} horizontal whether the front art is landscape (leaders, bases)
 * @property {boolean} backHorizontal whether the back art is landscape too (a leader with two landscape sides)
 *
 * @typedef {Object} IVariantCard
 * @property {string} title
 * @property {string | null} subtitle
 * @property {string} set the original's set code
 * @property {number} number the original's number in that set
 * @property {IVariantArt[]} arts the card's alternate arts, ordered by family and then set and number
 *
 * @typedef {Object} IVariantMap
 * @property {string} generatedAt when the map was built (ISO 8601)
 * @property {Record<string, IVariantCard>} cards keyed by the original's card id, the engine's card id
 */

const familyOrder = [ArtFamily.Hyperspace, ArtFamily.Showcase, ArtFamily.Prestige, ArtFamily.WeeklyPlay, ArtFamily.Promo];

/** The family of a printing's variant type, or null for the Standard family (the original's own art) */
function familyOf(variantType) {
    const withoutFoil = variantType.replace(/foil/i, '').trim();
    if (withoutFoil === 'Standard') {
        return null;
    }
    if (withoutFoil === 'Hyperspace') {
        return ArtFamily.Hyperspace;
    }
    if (withoutFoil === 'Showcase') {
        return ArtFamily.Showcase;
    }
    if (withoutFoil.includes('Prestige')) {
        return ArtFamily.Prestige;
    }
    if (withoutFoil === 'Weekly Play') {
        return ArtFamily.WeeklyPlay;
    }
    return ArtFamily.Promo;
}

/** A printing's variant type as the API names it ("Hyperspace Foil", "PQ Champion"), or "Promo" when it has none */
function variantTypeName(card) {
    const names = card.attributes.variantTypes?.data?.map((type) => type.attributes.name) ?? [];
    return names[0] ?? 'Promo';
}

/** How much a printing is preferred within its family: lower is better. A non-foil, then a non-serialized printing */
function preferenceOf(card) {
    const type = variantTypeName(card);
    return ((/foil/i).test(type) ? 2 : 0) + ((/serialized/i).test(type) ? 1 : 0);
}

/**
 * Orders the printings of one art, the one to keep first: the preferred printing, then the first printed. An art is
 * often printed again with the same picture (a Hyperspace art in a later set's reprint, a prize-wall promo in the next
 * season). The API doesn't promise an order (saved pages read by file name come in another), so without the second
 * rule a deploy could keep a different printing and download its images again. The API numbers a printing when it is
 * added, so the lowest id is the first printing.
 */
function comparePrintings(a, b) {
    return preferenceOf(a) - preferenceOf(b) || a.id - b.id;
}

/**
 * An art's link, exactly as the API gives it. Some links have two slashes after the host: that is part of the image's
 * address on the image server, which refuses the link with one slash.
 */
/** A printing's card id as the engine has it (`get-cards` uses `cardId`, or `cardUid` when there is none) */
function engineIdOf(card) {
    return card.attributes.cardId || card.attributes.cardUid;
}

function artLink(art) {
    return art?.data?.attributes?.url ?? null;
}

async function fetchPageAsync(page) {
    const url = `${apiUrl}?pagination[page]=${page}&pagination[pageSize]=${pageSize}`;
    for (let attempt = 1; ; attempt++) {
        try {
            // a stalled request is given up and tried again, so a deploy never waits on it for good
            const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            if (attempt >= 4) {
                throw new Error(`Could not read ${url}: ${error.message}`);
            }
            await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
        }
    }
}

async function fetchAllCardsAsync() {
    const first = await fetchPageAsync(1);
    const pageCount = first.meta.pagination.pageCount;
    const cards = [...first.data];
    for (let page = 2; page <= pageCount; page++) {
        cards.push(...(await fetchPageAsync(page)).data);
        process.stdout.write(`\rRead ${page} of ${pageCount} pages`);
    }
    process.stdout.write('\n');
    return cards;
}

function readSavedCards(folder) {
    return fs.readdirSync(folder)
        .filter((file) => file.endsWith('.json'))
        .flatMap((file) => JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')).data ?? []);
}

/** The name a card goes by in the engine's card list and in the API alike: its title and subtitle, quotes made plain */
function nameKeyOf(title, subtitle) {
    const plain = (text) => (text || '').replace(/“|”/g, '"').replace(/‘|’/g, '\'');
    return `${plain(title)}|${plain(subtitle)}`;
}

/**
 * @param {any[]} cards every printing from the API
 * @param {{ id: string, title: string, subtitle?: string }[]} [engineCards] the engine's card list (`_cardMap.json`).
 *   Given, each original is filed under the engine's card for it: the one with its id, or else the one with its title
 *   and subtitle (a card or token printed again in a later set as a new card, which the engine knows by its first
 *   printing). An original the engine has no card for is left out. Omitted, every original is kept, under its own id.
 * @returns {{ map: IVariantMap, skipped: number }} the map, and how many alternate printings were left out because the
 *   engine has no card for their original
 */
function buildVariantMap(cards, engineCards = undefined) {
    const byApiId = new Map(cards.map((card) => [card.id, card]));
    const engineIds = engineCards ? new Set(engineCards.map((card) => card.id)) : null;
    const engineIdsByName = new Map((engineCards ?? []).map((card) => [nameKeyOf(card.title, card.subtitle), card.id]));

    /** The printing a printing was made from, following `variantOf` and `reprintOf` back to the original */
    const originalOf = (card) => {
        const seen = new Set([card.id]);
        let current = card;
        for (;;) {
            const next = current.attributes.variantOf?.data ?? current.attributes.reprintOf?.data;
            if (!next || seen.has(next.id) || !byApiId.has(next.id)) {
                return current;
            }
            seen.add(next.id);
            current = byApiId.get(next.id);
        }
    };

    /** The engine's id for an original, or null when the engine has no card for it */
    const engineIdFor = (original) => {
        const ownId = engineIdOf(original);
        if (!engineIds || engineIds.has(ownId)) {
            return ownId;
        }
        return engineIdsByName.get(nameKeyOf(original.attributes.title, original.attributes.subtitle)) ?? null;
    };

    /** @type {Map<string, { originals: Set<any>, groups: Map<string, any[]> }>} engine id -> its originals and art groups */
    const byEngineId = new Map();
    let skipped = 0;
    for (const card of cards) {
        const original = originalOf(card);
        if (original === card) {
            continue;
        }
        const variantType = variantTypeName(card);
        const family = familyOf(variantType);
        if (!family) {
            continue;
        }
        const isOriginal = !original.attributes.variantOf?.data && !original.attributes.reprintOf?.data;
        const engineId = isOriginal ? engineIdFor(original) : null;
        if (!engineId) {
            skipped++;
            continue;
        }
        // one art per original and family, and per promo type, so a "PQ Champion" foil and non-foil are one art
        const groupKey = family === ArtFamily.Promo || family === ArtFamily.WeeklyPlay
            ? `${original.id}:${family}:${variantType.replace(/foil/i, '').trim()}`
            : `${original.id}:${family}`;
        if (!byEngineId.has(engineId)) {
            byEngineId.set(engineId, { originals: new Set(), groups: new Map() });
        }
        const entry = byEngineId.get(engineId);
        entry.originals.add(original);
        entry.groups.set(groupKey, [...(entry.groups.get(groupKey) ?? []), card]);
    }

    /** @type {Record<string, IVariantCard>} */
    const mapCards = {};
    for (const [engineId, { originals, groups }] of byEngineId) {
        const arts = [];
        for (const printings of groups.values()) {
            const chosen = [...printings].sort(comparePrintings)[0];
            const front = artLink(chosen.attributes.artFront);
            if (!front) {
                continue;
            }
            const variantType = variantTypeName(chosen);
            arts.push({
                id: chosen.attributes.cardUid,
                family: familyOf(variantType),
                variantType: variantType.replace(/\s*foil\s*/i, ' ').trim() || variantType,
                set: chosen.attributes.expansion.data.attributes.code,
                number: chosen.attributes.cardNumber,
                front,
                back: artLink(chosen.attributes.artBack),
                horizontal: chosen.attributes.artFrontHorizontal === true,
                backHorizontal: chosen.attributes.artBackHorizontal === true,
            });
        }
        if (arts.length === 0) {
            continue;
        }
        arts.sort((a, b) => familyOrder.indexOf(a.family) - familyOrder.indexOf(b.family) ||
          a.set.localeCompare(b.set) || a.number - b.number || a.id.localeCompare(b.id));
        // the printing the engine knows the card by, where it is one of them
        const original = [...originals].find((printing) => engineIdOf(printing) === engineId) ??
          [...originals].sort((a, b) => a.id - b.id)[0];
        mapCards[engineId] = {
            title: original.attributes.title,
            subtitle: original.attributes.subtitle || null,
            set: original.attributes.expansion.data.attributes.code,
            number: original.attributes.cardNumber,
            arts,
        };
    }

    const sortedCards = Object.fromEntries(Object.entries(mapCards).sort(([a], [b]) => a.localeCompare(b)));
    return { map: { generatedAt: new Date().toISOString(), cards: sortedCards }, skipped };
}

function printSummary(map, skipped) {
    const arts = Object.values(map.cards).flatMap((card) => card.arts);
    const byFamily = new Map(familyOrder.map((family) => [family, 0]));
    for (const art of arts) {
        byFamily.set(art.family, byFamily.get(art.family) + 1);
    }
    console.log(`${Object.keys(map.cards).length} cards have an alternate art; ${arts.length} arts in all, ` +
      `${arts.filter((art) => art.back).length} of them with a back side.`);
    for (const [family, count] of byFamily) {
        console.log(`  ${family}: ${count}`);
    }
    if (skipped > 0) {
        console.log(`${skipped} alternate printings left out: the engine has no card for their original.`);
    }
}

async function mainAsync() {
    const args = process.argv.slice(2);
    const options = new Map();
    const positional = [];
    for (let index = 0; index < args.length; index++) {
        if (args[index].startsWith('--')) {
            options.set(args[index], args[++index]);
        } else {
            positional.push(args[index]);
        }
    }
    const outputFile = positional[0];
    const unknownOptions = [...options.keys()].filter((option) => option !== '--from' && option !== '--cards');
    if (positional.length !== 1 || unknownOptions.length > 0 || [...options.values()].some((value) => !value)) {
        console.error('Usage: node build-variant-map.js <output file> [--cards <_cardMap.json>] [--from <folder of saved API pages>]');
        process.exit(2);
    }

    const engineCards = options.has('--cards') ? JSON.parse(fs.readFileSync(options.get('--cards'), 'utf8')) : undefined;
    const cards = options.has('--from') ? readSavedCards(options.get('--from')) : await fetchAllCardsAsync();
    const { map, skipped } = buildVariantMap(cards, engineCards);
    fs.mkdirSync(path.dirname(path.resolve(outputFile)), { recursive: true });
    fs.writeFileSync(outputFile, JSON.stringify(map, null, 1) + '\n');
    printSummary(map, skipped);
    console.log(`Written to ${outputFile}`);
}

if (require.main === module) {
    mainAsync().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = { ArtFamily, buildVariantMap };
