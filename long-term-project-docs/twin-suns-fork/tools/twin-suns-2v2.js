// 2v2 Twin Suns (Phase 8a) end to end on a self-hosted server. Needs the engine with bots
// (BOTS_ENABLED=true SELF_HOSTED=true npm run dev, :9500) and the client in self-hosted mode
// (NEXT_PUBLIC_SELF_HOSTED=true npm run dev, :3000), whose lobbies are private.
//
//   node twin-suns-2v2.js [outDir]
//
// Han creates a Twin Suns lobby with a test deck and turns on 2v2 Teams. Leia joins through the invite link, loads a test
// deck and lands on Team 2; Han moves her to Team 1 and seats two bots, who fill Team 2 (2v2-lobby). They play through
// the setup until the bots have taken their first turns. Then the table as Han sees it, his teammate Leia across from
// him (2v2-han), Leia's hand opened from her seat (2v2-teammate-hand), and the team chat as Leia sees it after Han
// writes to the team (2v2-team-chat). The hand is clicked by position, so this assumes 1440x1000.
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

/** Clicks the first of these buttons the page shows, if any */
const answer = async (page, names) => {
    for (const name of names) {
        const button = page.getByRole('button', { name, exact: true });
        if (await button.count() > 0 && await button.first().isVisible()) {
            await button.first().click();
            await page.waitForTimeout(1500);
            return true;
        }
    }
    return false;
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

    // Han creates a Twin Suns lobby and turns on 2v2 Teams
    const han = await newPlayer('Han');
    const format = han.locator('[role="combobox"]').first();
    if (!(await format.innerText()).includes('Twin Suns')) {
        await format.click();
        await han.locator('[role="option"]', { hasText: 'Twin Suns' }).click();
        await han.waitForTimeout(400);
    }
    await han.getByRole('button', { name: 'Create Game With Test Deck' }).click();
    await han.waitForURL('**/lobby*');
    await han.locator('button', { hasText: 'Copy Invite Link' }).waitFor({ timeout: 60000 });
    // the box shows the lobby's setting, so it is ticked once the server has turned teams on
    await han.getByLabel('2v2 Teams').click();
    await han.getByText('Han has turned on 2v2 teams').waitFor();
    await han.locator('button', { hasText: 'Copy Invite Link' }).click();
    const inviteLink = await han.evaluate(() => navigator.clipboard.readText());

    // Leia joins, on Team 2 until Han moves her to his team
    const leia = await newPlayer('Leia');
    await leia.goto(inviteLink, { waitUntil: 'networkidle' });
    await leia.waitForURL('**/lobby*');
    await leia.getByRole('button', { name: 'Load Test Deck' }).click();
    await leia.waitForTimeout(2500);
    await han.getByRole('group', { name: 'Team of Leia' }).getByRole('button', { name: 'Team 1' })
        .click();
    await han.waitForTimeout(800);

    // two Normal bots, who join the team with fewer players
    for (const bot of ['IG-88 (bot)', '4-LOM (bot)']) {
        await han.getByRole('button', { name: 'Add bot' }).first()
            .click();
        await han.getByText(bot).first()
            .waitFor();
    }
    await leia.getByRole('button', { name: 'Mark as ready' }).click();
    await han.waitForTimeout(1500);
    await shot(han, '2v2-lobby');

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
    await shot(han, '2v2-han');

    // Leia's hand, from her seat on Han's table
    await han.getByTestId('twin-suns-teammate').waitFor();
    const leiaSeat = han.locator('[data-testid^="twin-suns-info-"]', { has: han.getByTestId('twin-suns-teammate') });
    await leiaSeat.getByTestId('twin-suns-count-hand').click();
    await han.waitForTimeout(1200);
    await shot(han, '2v2-teammate-hand');
    await leiaSeat.getByTestId('twin-suns-count-hand').click();

    // Han writes to the team, and Leia reads it in the team chat
    for (const page of [han, leia]) {
        const openChat = page.getByRole('button', { name: 'Open chat drawer' });
        if (await openChat.count() > 0) {
            await openChat.first().click();
            await page.waitForTimeout(800);
        }
        await page.getByRole('button', { name: 'Team', exact: true }).click();
    }
    const input = han.getByPlaceholder('Chat');
    await input.fill('I\'ll go after IG-88\'s base, you hold the space arena');
    await input.press('Enter');
    await leia.waitForTimeout(2000);
    await shot(leia, '2v2-team-chat');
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
