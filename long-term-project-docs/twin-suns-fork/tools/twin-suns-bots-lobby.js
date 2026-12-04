// Bots in a private Twin Suns lobby, and the table they play at. Needs the engine with bots
// (BOTS_ENABLED=true SELF_HOSTED=true npm run dev, :9500) and the client in self-hosted mode
// (NEXT_PUBLIC_SELF_HOSTED=true npm run dev, :3000), whose lobbies are private.
//
//   node twin-suns-bots-lobby.js [outDir]
//
// Han creates a Twin Suns lobby with a test deck and seats a Normal bot and an Easy bot, leaving the fourth seat empty
// (bots-lobby-host). Han starts the game, keeps their hand while the bots mulligan (bots-table-resources), resources the
// first two cards of their hand and waits while the bots take their turns (bots-table-action). Screenshots at 1440x1000;
// the hand is clicked by position, so this assumes that window size.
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

const main = async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const host = await context.newPage();
    host.on('pageerror', (error) => console.log('page error:', error.message.split('\n')[0]));
    await host.goto(playUrl, { waitUntil: 'networkidle' });

    await host.getByLabel('Nickname').fill('Han');
    await host.getByRole('button', { name: 'Continue' }).click();
    await host.waitForTimeout(1500);
    const format = host.locator('[role="combobox"]').first();
    if (!(await format.innerText()).includes('Twin Suns')) {
        await format.click();
        await host.locator('[role="option"]', { hasText: 'Twin Suns' }).click();
        await host.waitForTimeout(400);
    }
    await host.getByRole('button', { name: 'Create Game With Test Deck' }).click();
    await host.waitForURL('**/lobby*');

    // a Normal bot, then an Easy one
    const addBot = host.getByRole('button', { name: 'Add bot' }).first();
    await addBot.waitFor({ timeout: 60000 });
    await addBot.click();
    await host.getByText('IG-88 (bot)').first()
        .waitFor();
    await host.getByRole('button', { name: 'Easy' }).first()
        .click();
    await host.getByRole('button', { name: 'Add bot' }).first()
        .click();
    await host.getByText('4-LOM (bot)').first()
        .waitFor();
    await host.waitForTimeout(1500);
    // the Players panel scrolled to its end: 4-LOM and the empty seat, with its Add bot button
    await host.getByRole('button', { name: 'Add bot' }).first()
        .evaluate((button) => {
            for (let node = button.parentElement; node; node = node.parentElement) {
                if (node.scrollHeight > node.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(node).overflowY)) {
                    node.scrollTop = node.scrollHeight;
                    return;
                }
            }
        });
    await shot(host, 'bots-lobby-host');

    // the game
    await host.getByRole('button', { name: 'Mark as ready' }).click();
    await host.getByRole('button', { name: /Start Game/i }).click();
    await host.waitForURL('**/GameBoard*', { timeout: 60000 });
    await host.waitForTimeout(3000);

    const clickIfShown = async (name) => {
        const button = host.getByRole('button', { name, exact: true });
        if (await button.count() > 0 && await button.first().isVisible()) {
            await button.first().click();
            return true;
        }
        return false;
    };

    // answer Han's prompts as they come: the initiative and the mulligan, up to choosing resources
    for (let step = 0; step < 60; step++) {
        if (await clickIfShown('Yourself') || await clickIfShown('Keep')) {
            await host.waitForTimeout(2500);
            continue;
        }
        if (await host.getByText('Select 2 cards to resource').count() > 0) {
            break;
        }
        await host.waitForTimeout(1000);
    }
    await shot(host, 'bots-table-resources');

    // two cards from Han's hand to resources, then the bots take their turns until Han's
    await host.mouse.click(345, 930);
    await host.waitForTimeout(800);
    await host.mouse.click(440, 930);
    await host.waitForTimeout(800);
    await host.getByText('Confirm Resources').click();
    await host.waitForTimeout(20000);
    await shot(host, 'bots-table-action');
    await browser.close();
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
