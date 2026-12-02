// Four players on a self-hosted server, end to end, as friends would play: each picks a nickname, the host creates a
// lobby with a pasted deck, the others join through the copied invite link and paste theirs, everyone readies, the
// host starts, and all four reach the board.
//
//   node twin-suns-selfhost.js <playUrl> <deckDir> [outDir]
//
// <deckDir> holds deck1.json ... deck4.json (deck JSON, as a player could paste; the engine's development-only
// GET /api/test-deck?format=twinSuns&cardPool=unlimited makes them). For a test server with Caddy's local certificates
// (https://play.localhost) the browser accepts them for *.localhost only.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [playUrl = 'https://play.localhost', deckDir = '.', outDir = '.'] = process.argv.slice(2);
const nicknames = ['Han', 'Leia', 'Chewie', 'Lando'];
const deck = (i) => fs.readFileSync(path.join(deckDir, `deck${i + 1}.json`), 'utf8');

const shot = async (page, name) => {
    await page.mouse.move(5, 995);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

/** The deck box: the field under "Deck link ... OR paste deck JSON directly" (on the home page and in the lobby) */
const deckBox = (page) => page.locator('.MuiFormControl-root', { hasText: 'OR paste deck JSON directly' }).locator('input, textarea')
    .first();

const main = async () => {
    const isLocalTestServer = new URL(playUrl).hostname.endsWith('.localhost');
    const browser = await chromium.launch({ args: isLocalTestServer ? ['--host-resolver-rules=MAP *.localhost 127.0.0.1'] : [] });
    const newPlayer = async (url) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: isLocalTestServer });
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(playUrl).origin });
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

    // the host: nickname, then the home page's create-lobby form
    const host = await newPlayer(playUrl);
    await shot(host, '01-nickname-prompt');
    await pickNickname(host, nicknames[0]);
    await shot(host, '02-home-page');
    await deckBox(host).fill(deck(0));
    await host.waitForTimeout(500);
    await host.getByRole('button', { name: 'Create Game', exact: true }).click();
    await host.waitForURL('**/lobby');
    await host.locator('button', { hasText: 'Copy Invite Link' }).waitFor({ timeout: 60000 })
        .catch(async (error) => {
            await shot(host, 'error-host-lobby');
            throw error;
        });
    await host.locator('button', { hasText: 'Copy Invite Link' }).click();
    const inviteLink = await host.evaluate(() => navigator.clipboard.readText());
    console.log('invite link:', inviteLink);

    // the guests: open the link, pick a nickname, paste a deck
    const players = [host];
    for (let i = 1; i < 4; i++) {
        const guest = await newPlayer(inviteLink);
        await pickNickname(guest, nicknames[i]);
        await guest.waitForURL('**/lobby*');
        await guest.waitForTimeout(1500);
        await deckBox(guest).fill(deck(i));
        await guest.getByRole('button', { name: 'Import Deck' }).click();
        await guest.waitForTimeout(2500);
        players.push(guest);
    }
    await shot(host, '03-lobby-four-players');

    for (const page of players) {
        await page.getByRole('button', { name: /ready/i }).first()
            .click();
        await page.waitForTimeout(800);
    }
    await host.getByRole('button', { name: /start/i }).first()
        .click();
    for (const page of players) {
        await page.waitForURL('**/GameBoard', { timeout: 30000 });
    }
    await host.waitForTimeout(3000);
    await shot(host, '04-game-started-host');
    await shot(players[2], '05-game-started-guest');
    console.log('all four players reached the board');
    await browser.close();
};

main().catch((error) => {
    console.error(error.message.split('\n')[0]);
    process.exitCode = 1;
});
