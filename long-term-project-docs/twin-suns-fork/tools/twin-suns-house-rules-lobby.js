// The house rules in a private Twin Suns lobby, as the host and a guest see them. Needs the engine (npm run dev, :9500)
// and the client in self-hosted mode (NEXT_PUBLIC_SELF_HOSTED=true npm run dev, :3000), whose lobbies are private.
//
//   node twin-suns-house-rules-lobby.js [outDir]
//
// Han creates a Twin Suns lobby with a test deck, gives every base 10 extra HP and adds the Credit and Restore counters.
// Leia joins through the invite link and loads a test deck. Screenshots of both views go to outDir (default: the cwd)
// at 1440x1000, with the lobby's left panel scrolled down to its settings (the panel is capped at 45% of the window).
const { chromium } = require('playwright');
const path = require('path');

const playUrl = 'http://localhost:3000';
const outDir = process.argv[2] ?? '.';

/** Scrolls the panel holding the House Rules to its end, so the private lobby's settings are in view */
const scrollToSettings = (page) => page.getByText('House Rules').evaluate((heading) => {
    for (let node = heading.parentElement; node; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight + 1 && getComputedStyle(node).overflowY === 'auto') {
            node.scrollTop = node.scrollHeight;
            return;
        }
    }
});

const shot = async (page, name) => {
    await page.mouse.move(5, 995);
    await scrollToSettings(page);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

const main = async () => {
    const browser = await chromium.launch();
    const newPlayer = async (url) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: playUrl });
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log('page error:', error.message.split('\n')[0]));
        await page.goto(url, { waitUntil: 'networkidle' });
        return page;
    };
    const pickNickname = async (page, nickname) => {
        await page.getByLabel('Nickname').fill(nickname);
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.waitForTimeout(1500);
    };

    // the host: a Twin Suns lobby with a test deck (the format a self-hosted server starts with)
    const host = await newPlayer(playUrl);
    await pickNickname(host, 'Han');
    const format = host.locator('[role="combobox"]').first();
    if (!(await format.innerText()).includes('Twin Suns')) {
        await format.click();
        await host.locator('[role="option"]', { hasText: 'Twin Suns' }).click();
        await host.waitForTimeout(400);
    }
    await host.getByRole('button', { name: 'Create Game With Test Deck' }).click();
    await host.waitForURL('**/lobby*');
    await host.getByText('House Rules').waitFor({ timeout: 60000 });

    // the house rules
    const extraHp = host.getByLabel('Extra base HP');
    await extraHp.fill('10');
    await extraHp.press('Enter');
    // the box is ticked once the server's lobby state says so
    const counters = host.getByLabel('Credit and Restore Counters');
    await counters.click();
    await host.waitForFunction(() => document.querySelector('input[type="checkbox"]:checked') !== null, null, { timeout: 10000 })
        .catch(async (error) => {
            await shot(host, 'error-house-rules');
            throw error;
        });

    // a guest joins through the invite link
    await host.locator('button', { hasText: 'Copy Invite Link' }).click();
    const inviteLink = await host.evaluate(() => navigator.clipboard.readText());
    const guest = await newPlayer(inviteLink);
    await pickNickname(guest, 'Leia');
    await guest.waitForURL('**/lobby*');
    await guest.getByRole('button', { name: 'Load Test Deck' }).click();
    await guest.waitForTimeout(2000);

    await shot(host, 'house-rules-lobby-host');
    await shot(guest, 'house-rules-lobby-guest');
    await browser.close();
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
