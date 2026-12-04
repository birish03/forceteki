/**
 * Makes the alternate-art images the self-hosted server serves, and the catalogue the engine reads (the Twin Suns
 * fork's roadmap, Phase 6b.2, step 2). deploy.sh runs it in a Node container after build-variant-map.js:
 *
 *   node build-card-art.js <variant map> <output folder> [--limit <cards>] [--concurrency <downloads>]
 *
 * The output folder keeps its contents between deploys, so each deploy only fetches the arts it doesn't have yet:
 * - `originals/<file>.<ext>`: the images as the official image server sends them, kept so the images can be made again
 *   (a new size, say) without downloading everything again;
 * - `images/<version>/{standard,truncated}/<file>.webp`: what Caddy serves at `/card-art/` (names and sizes in
 *   card-art-layout.js). The `images` folder itself is never removed, as Caddy has it mounted;
 * - `catalogue.json`: the arts the server has every image of, for the engine.
 *
 * Files the map no longer names are removed, and so are the folders of older image versions. An art whose image could
 * not be fetched or read is left out of the catalogue and tried again at the next deploy; that never fails the run.
 * `--limit` takes only the first cards of the map, for trying the tool out.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { ImageFormat, buildCatalogue, facesOf, imageFilesOf, imageSizes, imageVersion } = require('./card-art-layout');

/** Writes a file under a temporary name and then moves it into place, so a half-written file never looks done */
function writeFileAtomically(file, data) {
    const temporary = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(temporary, data);
    fs.renameSync(temporary, file);
}

function extensionOf(url) {
    const extension = path.extname(new URL(url).pathname).toLowerCase();
    return ['.png', '.jpg', '.jpeg', '.webp'].includes(extension) ? extension : '.png';
}

async function downloadAsync(url, file) {
    for (let attempt = 1; ; attempt++) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            writeFileAtomically(file, Buffer.from(await response.arrayBuffer()));
            return;
        } catch (error) {
            if (attempt >= 3) {
                throw new Error(`could not download ${url}: ${error.message}`);
            }
            await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
        }
    }
}

/** The whole card, scaled so its longer side is 400 px and lightly sharpened, as Karabast's `standard` images */
function makeStandardAsync(original) {
    return sharp(original)
        .resize({ width: imageSizes.standardMaxSide, height: imageSizes.standardMaxSide, fit: 'inside' })
        .sharpen({ sigma: 1, m1: 0.5, m2: 0.5 })
        .webp({ quality: imageSizes.webpQuality })
        .toBuffer();
}

/** The top and bottom of an upright standard image, joined: what a card in play shows, as Karabast's `truncated` */
async function makeTruncatedAsync(standard) {
    const { width, height } = await sharp(standard).metadata();
    const top = Math.min(imageSizes.truncatedTop, height);
    const bottom = Math.min(imageSizes.truncatedBottom, height - top);

    /** A band of the image, the full width across, from `from` down `rows` rows */
    const bandAsync = (from, rows) => sharp(standard).extract({ left: 0, top: from, width, height: rows })
        .toBuffer();

    const parts = [{ input: await bandAsync(0, top), top: 0, left: 0 }];
    if (bottom > 0) {
        parts.push({ input: await bandAsync(height - bottom, bottom), top, left: 0 });
    }
    const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
    const joined = await sharp({ create: { width, height: top + bottom, channels: 4, background: transparent } })
        .composite(parts)
        .png()
        .toBuffer();
    return sharp(joined)
        .resize({ width: imageSizes.truncatedMaxSide, height: imageSizes.truncatedMaxSide, fit: 'inside' })
        .webp({ quality: imageSizes.webpQuality })
        .toBuffer();
}

/** Runs `work` over `items`, at most `concurrency` at a time */
async function forEachLimitedAsync(items, concurrency, work) {
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next++];
            await work(item);
        }
    });
    await Promise.all(workers);
}

/** Removes the files in a folder that `keep` doesn't name (by file name), and keeps the folder */
function removeOtherFiles(folder, keep) {
    let removed = 0;
    for (const entry of fs.readdirSync(folder)) {
        if (!keep.has(entry)) {
            fs.rmSync(path.join(folder, entry), { recursive: true, force: true });
            removed++;
        }
    }
    return removed;
}

function parseArgs(args) {
    const options = new Map();
    const positional = [];
    for (let index = 0; index < args.length; index++) {
        if (args[index].startsWith('--')) {
            options.set(args[index], args[++index]);
        } else {
            positional.push(args[index]);
        }
    }
    const numberOption = (name, fallback) => {
        const value = options.has(name) ? Number(options.get(name)) : fallback;
        return Number.isInteger(value) && value > 0 ? value : null;
    };
    const limit = numberOption('--limit', Number.MAX_SAFE_INTEGER);
    const concurrency = numberOption('--concurrency', 6);
    const unknown = [...options.keys()].filter((name) => name !== '--limit' && name !== '--concurrency');
    if (positional.length !== 2 || unknown.length > 0 || !limit || !concurrency) {
        console.error('Usage: node build-card-art.js <variant map> <output folder> [--limit <cards>] [--concurrency <downloads>]');
        process.exit(2);
    }
    return { mapFile: positional[0], outputFolder: positional[1], limit, concurrency };
}

async function mainAsync() {
    const { mapFile, outputFolder, limit, concurrency } = parseArgs(process.argv.slice(2));
    const fullMap = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
    const variantMap = { ...fullMap, cards: Object.fromEntries(Object.entries(fullMap.cards).slice(0, limit)) };

    const originalsFolder = path.join(outputFolder, 'originals');
    const imagesFolder = path.join(outputFolder, 'images');
    const versionFolder = path.join(imagesFolder, imageVersion);
    for (const folder of [originalsFolder, ...Object.values(ImageFormat).map((format) => path.join(versionFolder, format))]) {
        fs.mkdirSync(folder, { recursive: true });
    }

    const faces = Object.values(variantMap.cards).flatMap((card) => card.arts.flatMap(facesOf));
    const originalOf = (face) => path.join(originalsFolder, face.file + extensionOf(face.url));
    const imageFileOf = (imageFile) => path.join(versionFolder, imageFile);

    let downloaded = 0;
    let made = 0;
    const failures = [];
    await forEachLimitedAsync(faces, concurrency, async (face) => {
        const imageFiles = imageFilesOf(face);
        if (imageFiles.every((imageFile) => fs.existsSync(imageFileOf(imageFile)))) {
            return;
        }
        try {
            const original = originalOf(face);
            if (!fs.existsSync(original)) {
                await downloadAsync(face.url, original);
                downloaded++;
            }
            const standard = await makeStandardAsync(original);
            if (face.portrait) {
                writeFileAtomically(imageFileOf(`${ImageFormat.Truncated}/${face.file}.webp`), await makeTruncatedAsync(standard));
            }
            writeFileAtomically(imageFileOf(`${ImageFormat.Standard}/${face.file}.webp`), standard);
            made++;
        } catch (error) {
            failures.push(`${face.file}: ${error.message}`);
        }
        if ((downloaded + made) % 100 === 0) {
            process.stdout.write(`\r${downloaded} downloaded, ${made} made`);
        }
    });
    process.stdout.write('\n');

    // what the map no longer names: old originals and images, and older image versions
    const keepOriginals = new Set(faces.map((face) => path.basename(originalOf(face))));
    const keepImages = new Set(faces.map((face) => `${face.file}.webp`));
    let removed = removeOtherFiles(originalsFolder, keepOriginals);
    for (const format of Object.values(ImageFormat)) {
        removed += removeOtherFiles(path.join(versionFolder, format), keepImages);
    }
    removed += removeOtherFiles(imagesFolder, new Set([imageVersion]));

    const catalogue = buildCatalogue(variantMap, (imageFile) => fs.existsSync(imageFileOf(imageFile)));
    writeFileAtomically(path.join(outputFolder, 'catalogue.json'), JSON.stringify(catalogue, null, 1) + '\n');

    const catalogueArts = Object.values(catalogue.cards).reduce((total, arts) => total + arts.length, 0);
    const mapArts = Object.values(variantMap.cards).reduce((total, card) => total + card.arts.length, 0);
    console.log(`${downloaded} images downloaded and ${made} made; ${removed} old files removed.`);
    console.log(`Catalogue: ${catalogueArts} of ${mapArts} arts, for ${Object.keys(catalogue.cards).length} cards.`);
    if (failures.length > 0) {
        console.log(`${failures.length} images failed and will be tried again next time:`);
        for (const failure of failures.slice(0, 20)) {
            console.log(`  ${failure}`);
        }
    }
}

mainAsync().catch((error) => {
    console.error(error);
    process.exit(1);
});
