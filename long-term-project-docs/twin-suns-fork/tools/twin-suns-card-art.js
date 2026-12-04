// Alternate card art (Phase 6b.2) end to end on a self-hosted server. Needs the engine with the art catalogue
// (BOTS_ENABLED=true SELF_HOSTED=true CARD_ART_CATALOGUE=<selfhost/card-art-build/catalogue.json> npm run dev, :9500)
// and the client in self-hosted mode (NEXT_PUBLIC_SELF_HOSTED=true npm run dev, :3000) serving the images under
// /card-art/. On the server Caddy does that; for a local run, link the client's public/card-art to
// selfhost/card-art-build/images.
//
//   node twin-suns-card-art.js [outDir]
//
// Leia picks Standard in Preferences → Cosmetics → Card Art (card-art-setting) and Han keeps the default, Best
// available. Han creates a Twin Suns lobby with a test deck, Leia joins through the invite link and loads a test deck,
// Han seats two bots (the engine needs BOTS_ENABLED=true), and they play through the setup until the bots have taken
// their first turns. Then the board as Han and Leia see it (card-art-han, card-art-leia), and how many of the images on
// it are alternate arts, and whether each loaded. The hand is clicked by position, so this assumes 1440x1000.
const { chromium } = require('playwright');
const path = require('path');

const playUrl = 'http://localhost:3000';
const outDir = process.argv[2] ?? '.';

const shot = async (page, name) => {
    await page.mouse.move(5, 995);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    console.log('saved', name);
};

/** The card images on a page: how many link to an alternate art, and how many of those failed to load */
const artImages = (page) => page.locator('img').evaluateAll((images) => {
    const alternate = images.filter((image) => image.getAttribute('src')?.startsWith('/card-art/'));
    return {
        alternate: alternate.length,
        standard: images.filter((image) => image.getAttribute('src')?.includes('karabast-data')).length,
        broken: alternate.filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.getAttribute('src')),
    };
});

/** Clicks the first of these prompt buttons the page shows, if any */
const answer = async (page, labels) => {
    for (const label of labels) {
        const button = page.getByRole('button', { name: label, exact: true });
        if (await button.count() > 0 && await button.first().isVisible()) {
            await button.first().click();
            await page.waitForTimeout(2500);
            return label;
        }
    }
    return null;
};

/** Every page opened, so a failed run can show where each player was */
const pages = [];

const main = async () => {
    const browser = await chromium.launch();
    const newPlayer = async (nickname) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: playUrl });
        const page = await context.newPage();
        pages.push(page);
        page.on('pageerror', (error) => console.log(`${nickname}: page error:`, error.message.split('\n')[0]));
        await page.goto(playUrl, { waitUntil: 'networkidle' });
        await page.getByLabel('Nickname').fill(nickname);
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.waitForTimeout(1500);
        return page;
    };

    // Leia chooses Standard
    const leia = await newPlayer('Leia');
    await leia.getByTestId('self-hosted-cosmetics').click();
    await leia.waitForURL('**/Preferences*');
    await leia.getByTestId('cosmetics-tab').getByText('Card Art', { exact: true })
        .click();
    await leia.locator('input[type="radio"][value="standard"]').check();
    await leia.waitForTimeout(800);
    await shot(leia, 'card-art-setting');

    // Han creates the lobby with the default, Best available
    const han = await newPlayer('Han');
    await han.getByRole('button', { name: 'Create Game With Test Deck' }).click();
    await han.waitForURL('**/lobby*');
    await han.locator('button', { hasText: 'Copy Invite Link' }).waitFor({ timeout: 60000 });
    await han.locator('button', { hasText: 'Copy Invite Link' }).click();
    const inviteLink = await han.evaluate(() => navigator.clipboard.readText());

    await leia.goto(inviteLink, { waitUntil: 'networkidle' });
    await leia.waitForURL('**/lobby*');
    await leia.getByRole('button', { name: 'Load Test Deck' }).click();
    await leia.waitForTimeout(2500);

    // two Normal bots in the other seats; they get the default, Best available
    for (const bot of ['IG-88 (bot)', '4-LOM (bot)']) {
        await han.getByRole('button', { name: 'Add bot' }).first()
            .click();
        await han.getByText(bot).first()
            .waitFor();
    }
    await leia.getByRole('button', { name: 'Mark as ready' }).click();
    await han.getByRole('button', { name: 'Mark as ready' }).click();
    await han.getByRole('button', { name: /Start Game/i }).click();
    for (const page of [han, leia]) {
        await page.waitForURL('**/GameBoard*', { timeout: 60000 });
    }
    await han.waitForTimeout(3000);

    // the setup: whoever is asked takes the initiative, both keep their hands and resource two cards, then the bots play
    const resourced = new Set();
    for (let step = 0; step < 60 && resourced.size < 2; step++) {
        for (const page of [han, leia]) {
            if (resourced.has(page)) {
                continue;
            }
            const clicked = await answer(page, ['Yourself', 'Keep']);
            if (!clicked && await page.getByText('Select 2 cards to resource').count() > 0) {
                await page.mouse.click(345, 930);
                await page.waitForTimeout(800);
                await page.mouse.click(440, 930);
                await page.waitForTimeout(800);
                await page.getByText('Confirm Resources').click();
                resourced.add(page);
            }
        }
        await han.waitForTimeout(1000);
    }
    await han.waitForTimeout(20000);

    await shot(han, 'card-art-han');
    await shot(leia, 'card-art-leia');
    console.log('Han sees', await artImages(han));
    console.log('Leia sees', await artImages(leia));
    await browser.close();
};

main().catch(async (error) => {
    console.error(error.message.split('\n')[0]);
    for (const [index, page] of pages.entries()) {
        await page.screenshot({ path: path.join(outDir, `error-${index}.png`) }).catch(() => undefined);
    }
    // the browser is still open, and would keep the process running
    process.exit(1);
});
