/**
 * Turns the self-hosted server's card back and table background images into the files the server serves, and the
 * catalogue the engine reads (the Twin Suns fork's roadmap, Phase 6b.1). deploy.sh runs it in a Node container:
 *
 *   node build-cosmetics.js <images folder> <output folder>
 *
 * - <images folder> holds `cardbacks/` and `backgrounds/` (selfhost/cosmetics/, see its README). The file name is the
 *   title players see: `Black Sleeves.png` is "Black Sleeves". PNG, JPEG and WebP are read.
 * - <output folder> is emptied (but kept, as Caddy has its images folder mounted), then gets `images/<type>s/<name>.<hash>.webp`, which Caddy serves as `/cosmetics/...`,
 *   and `catalogue.json`, which the stack's database step loads (server/utils/cosmetics/CosmeticsCatalogue.ts).
 *
 * Each image is converted to WebP and made no larger than Karabast's own default of its kind; a smaller image keeps its
 * size. Its id comes from the file name, so a player's choice survives a redeploy, and its file name carries a hash of
 * its contents, so a replaced image is never served from a browser's cache. Karabast's default card back and background
 * stay in the catalogue as "Default".
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const kinds = [
    {
        type: 'cardback',
        folder: 'cardbacks',
        maxSize: { width: 718, height: 1000 },
        defaultPath: 'https://karabast-data.s3.amazonaws.com/game/swu-cardback.webp',
    },
    {
        type: 'background',
        folder: 'backgrounds',
        maxSize: { width: 2880, height: 1800 },
        defaultPath: 'https://karabast-data.s3.amazonaws.com/ui/board-background-1.webp',
    },
];

const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** A file name as an id-friendly slug: `Darth Vader LAW Sleeves.png` is `darth-vader-law-sleeves` */
function slugOf(fileName) {
    return path.parse(fileName).name
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 80);
}

/** A file name as the title players see: the name without its extension, spaces tidied */
function titleOf(fileName) {
    return path.parse(fileName).name.replace(/[_\s]+/g, ' ')
        .trim()
        .substring(0, 100);
}

/** Removes everything in a folder, apart from the named entries, and keeps the folder itself */
function emptyFolder(folder, keep = []) {
    for (const entry of fs.readdirSync(folder)) {
        if (!keep.includes(entry)) {
            fs.rmSync(path.join(folder, entry), { recursive: true, force: true });
        }
    }
}

async function buildKindAsync(kind, imagesRoot, outputRoot) {
    const sourceFolder = path.join(imagesRoot, kind.folder);
    const files = fs.existsSync(sourceFolder)
        ? fs.readdirSync(sourceFolder).filter((name) => imageExtensions.has(path.extname(name).toLowerCase()))
            .sort((a, b) => a.localeCompare(b))
        : [];

    const outputFolder = path.join(outputRoot, 'images', kind.folder);
    fs.mkdirSync(outputFolder, { recursive: true });

    const cosmetics = [{ id: `${kind.type}-default`, title: 'Default', type: kind.type, path: kind.defaultPath }];
    const slugs = new Map();
    for (const fileName of files) {
        const slug = slugOf(fileName);
        if (!slug || slug === 'default') {
            throw new Error(`${kind.folder}/${fileName}: rename it, the name can't be used for a ${kind.type}`);
        }
        if (slugs.has(slug)) {
            throw new Error(`${kind.folder}/${fileName} and ${kind.folder}/${slugs.get(slug)} would have the same name: rename one of them`);
        }
        slugs.set(slug, fileName);

        const webp = await sharp(path.join(sourceFolder, fileName))
            .rotate()
            .resize({ ...kind.maxSize, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85 })
            .toBuffer({ resolveWithObject: true });
        const hash = crypto.createHash('sha256').update(webp.data)
            .digest('hex')
            .substring(0, 10);
        const outputName = `${slug}.${hash}.webp`;
        fs.writeFileSync(path.join(outputFolder, outputName), webp.data);

        cosmetics.push({ id: `${kind.type}-${slug}`, title: titleOf(fileName), type: kind.type, path: `/cosmetics/${kind.folder}/${outputName}` });
        console.log(`  ${kind.folder}/${fileName} -> ${outputName} (${webp.info.width}x${webp.info.height}, ${Math.round(webp.data.length / 1024)} KB)`);
    }
    return cosmetics;
}

async function mainAsync() {
    const [imagesRoot, outputRoot] = process.argv.slice(2);
    if (!imagesRoot || !outputRoot) {
        throw new Error('Usage: node build-cosmetics.js <images folder> <output folder>');
    }

    // Empty the output rather than delete it: the running Caddy serves the images folder from a bind mount, which a
    // deleted and recreated folder would leave pointing at nothing until Caddy restarts
    const imagesOutput = path.join(outputRoot, 'images');
    fs.mkdirSync(imagesOutput, { recursive: true });
    emptyFolder(outputRoot, ['images']);
    emptyFolder(imagesOutput);

    const cosmetics = [];
    for (const kind of kinds) {
        cosmetics.push(...await buildKindAsync(kind, imagesRoot, outputRoot));
    }

    fs.writeFileSync(path.join(outputRoot, 'catalogue.json'), JSON.stringify({ cosmetics }, null, 4) + '\n');
    const counts = kinds.map((kind) => `${cosmetics.filter((cosmetic) => cosmetic.type === kind.type).length - 1} ${kind.folder}`);
    console.log(`Cosmetics: ${counts.join(' and ')}, plus Karabast's defaults.`);
}

mainAsync().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
