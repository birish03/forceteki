// Twin Suns 4-player browser run. Needs the engine (npm run dev, :9500) and the client (npm run dev, :3000) running.
//
//   node twin-suns-4p.js [outDir]
//
// Four anonymous browsers: one creates a Twin Suns lobby with a test deck, three join and load test decks, all ready up
// and the owner starts. The script then plays setup (initiative, mulligans, resources) and the first few actions of the
// action phase, saving screenshots of the 4-player board to outDir (default: the cwd) at 1440x1000.
const { chromium } = require('playwright');
const path = require('path');

const outDir = process.argv[2] ?? '.';
// the mouse is moved off the board first, so no card preview is open in the screenshot
const shot = async (page, name) => {
    await page.mouse.move(1300, 990);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

const enabledButtons = (page) => page.$$eval('button', (els) => els.filter((e) => !e.disabled && e.offsetParent !== null)
    .map((e) => e.innerText.trim())
    .filter(Boolean));
const clickButton = async (page, name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await page.locator('button:visible', { hasText: new RegExp(`^\\s*${escaped}\\s*$`) }).first()
        .click();
    await page.waitForTimeout(900);
};
const menuTitle = (page) => page.locator('[data-testid="gameboard-board-wrapper"]').innerText()
    .catch(() => '');

/** Selects `count` cards from the player's hand (the bottom tray), then clicks Done. */
async function resourceCards(page, count) {
    const hand = await page.locator('img').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height };
    }));
    const cards = hand.filter((b) => b.y > 860 && b.h > 60 && b.x > 300 && b.x < 1150).slice(0, count);
    for (const card of cards) {
        await page.mouse.click(card.x, card.y);
        await page.waitForTimeout(400);
    }
    const buttons = await enabledButtons(page);
    const done = buttons.find((text) => (/^(Done|Confirm|Resource|Submit)/i).test(text));
    if (!done) {
        throw new Error(`no button to finish selecting cards; buttons are ${JSON.stringify(buttons)}`);
    }
    await clickButton(page, done);
}

(async () => {
    const browser = await chromium.launch();
    const newPlayer = async () => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log('page error:', error.message.split('\n')[0]));
        await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
        await page.waitForTimeout(1500);
        return page;
    };

    const owner = await newPlayer();
    await owner.getByText('CREATE LOBBY').click();
    await owner.waitForTimeout(800);
    await owner.locator('[role="combobox"]').nth(3)
        .click();
    await owner.waitForTimeout(400);
    await owner.locator('[role="option"]', { hasText: 'Twin Suns' }).click();
    await owner.waitForTimeout(400);
    await owner.getByRole('button', { name: 'Create Game With Test Deck' }).click();
    await owner.waitForURL('**/lobby');
    await owner.waitForTimeout(1500);

    const players = [owner];
    for (let i = 0; i < 3; i++) {
        const page = await newPlayer();
        await page.getByRole('button', { name: 'Join' }).first()
            .click();
        await page.waitForURL('**/lobby');
        await page.waitForTimeout(1500);
        await page.getByRole('button', { name: 'Load Test Deck' }).click();
        await page.waitForTimeout(2000);
        players.push(page);
    }
    for (const page of players) {
        await page.getByRole('button', { name: /ready/i }).first()
            .click();
        await page.waitForTimeout(700);
    }
    await owner.getByRole('button', { name: /start/i }).first()
        .click();
    for (const page of players) {
        await page.waitForURL('**/GameBoard');
    }
    await owner.waitForTimeout(3000);
    await shot(owner, '01-setup-initiative');

    // setup: the initiative choice, mulligans and resources
    for (let step = 0; step < 30; step++) {
        let acted = false;
        for (const page of players) {
            const buttons = await enabledButtons(page);
            const choice = ['Yourself', 'Keep', 'Keep Hand', 'Do Not Mulligan', 'Don\'t Mulligan', 'No'].find((text) => buttons.includes(text));
            if (choice) {
                await clickButton(page, choice);
                acted = true;
                continue;
            }
            const text = await menuTitle(page);
            const resourceMatch = text.match(/Select (\d+) cards? to resource/);
            if (resourceMatch) {
                await resourceCards(page, Number(resourceMatch[1]));
                acted = true;
            }
        }
        if (!acted) {
            break;
        }
    }
    await owner.waitForTimeout(1500);

    const activeIndex = async () => {
        for (let i = 0; i < players.length; i++) {
            if ((await enabledButtons(players[i])).some((text) => text.startsWith('Claim') || text === 'Pass')) {
                return i;
            }
        }
        return -1;
    };

    let active = await activeIndex();
    console.log('first active player', active);
    for (let i = 0; i < players.length; i++) {
        await shot(players[i], `02-action-phase-player${i + 1}`);
    }

    // the active player claims Blast: 1 damage to each opponent's base (CR 12.5.2a)
    await players[active].getByRole('button', { name: /^Claim/ }).first()
        .click();
    await players[active].waitForTimeout(600);
    await players[active].getByText('Blast', { exact: true }).last()
        .click();
    await players[active].waitForTimeout(2000);
    const blaster = active;
    active = await activeIndex();
    console.log('after Blast, active player', active);
    await shot(players[blaster], '03-after-blast-blaster');
    await shot(players[active], '04-after-blast-next-player');

    // the next player claims Plan, then the one after looks at a different opponent by clicking their panel
    await players[active].getByRole('button', { name: /^Claim/ }).first()
        .click();
    await players[active].waitForTimeout(600);
    await players[active].getByText('Plan', { exact: true }).last()
        .click();
    await players[active].waitForTimeout(1500);
    const planner = active;
    // Plan: put a card from hand on the bottom of the deck
    await resourceCards(players[planner], 1).catch(() => undefined);
    await players[planner].waitForTimeout(1500);
    active = await activeIndex();
    console.log('after Plan, active player', active);
    await shot(players[active], '05-third-player-turn');

    const panels = players[active].locator('[data-testid^="twin-suns-opponent-"][role="group"]');
    const panelCount = await panels.count();
    for (let i = 0; i < panelCount; i++) {
        if (await panels.nth(i).getAttribute('aria-current') !== 'true') {
            await panels.nth(i).click();
            await players[active].waitForTimeout(800);
            break;
        }
    }
    await shot(players[active], '06-other-opponent-focused');

    // attack with a ready unit if the active player has one: the target prompt covers every opponent
    const buttons = await enabledButtons(players[active]);
    console.log('active player buttons', buttons);
    await browser.close();
})();
