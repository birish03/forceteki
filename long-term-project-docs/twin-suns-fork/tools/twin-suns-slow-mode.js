// Slow mode (beta), live: Han hosts a private Twin Suns lobby with three Hard bots, turns the slow mode on in the lobby
// (its defaults: 1 s a click, 0.75 s more after damage, every part on), and plays on as the bots take their turns:
// claiming a counter when Han cannot pass yet (Blast first, which asks nothing more), and passing otherwise. On the way
// it turns Han's own arrows on from the in-game Accessibility tab. Needs the engine with bots
// (BOTS_ENABLED=true SELF_HOSTED=true npm run dev, :9500) and the client in self-hosted mode
// (NEXT_PUBLIC_SELF_HOSTED=true npm run dev, :3000), whose lobbies are private.
//
//   node twin-suns-slow-mode.js [outDir]
//
// Saves the lobby's slow mode settings, the in-game Current Game and Accessibility tabs, and a board screenshot at
// most every 700 ms while a bot's pick or a number is drawn (each named for the seconds since the action phase
// started and how many picks, numbers, arrows and marks it shows). Every game state's `clarity` is logged to
// clarity.log. Screenshots at 1440x1000; the hand is clicked by position, so this assumes that window size.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const playUrl = 'http://localhost:3000';
const outDir = process.argv[2] ?? '.';
fs.mkdirSync(outDir, { recursive: true });

const shot = async (page, name, options = {}) => {
    await page.screenshot({ path: path.join(outDir, `${name}.png`), ...options });
    console.log('saved', name);
};

const main = async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const host = await context.newPage();
    host.on('pageerror', (error) => console.log('page error:', error.message.split('\n')[0]));
    host.on('console', (message) => {
        if (message.type() === 'error') {
            console.log('console error:', message.text().split('\n')[0].slice(0, 200));
        }
    });
    const clarityLog = [];
    const t0 = Date.now();
    host.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.includes('"gamestate"')) {
            return;
        }
        try {
            const [, state] = JSON.parse(payload.slice(payload.indexOf('[')));
            const active = Object.entries(state.players ?? {}).find(([, player]) => player.isActionPhaseActivePlayer)?.[1]?.name;
            clarityLog.push(`${((Date.now() - t0) / 1000).toFixed(1)}s active=${active} clarity=${JSON.stringify(state.clarity)} anims=${(state.newAnimations ?? []).map((a) => a.kind).join(',')}`);
        } catch (error) {
            clarityLog.push('unparsed ' + error.message);
        }
    }));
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

    // three Hard bots
    const addBot = host.getByRole('button', { name: 'Add bot' }).first();
    await addBot.waitFor({ timeout: 60000 });
    for (let i = 0; i < 3; i++) {
        await host.getByRole('button', { name: 'Hard' }).first()
            .click();
        await host.getByRole('button', { name: 'Add bot' }).first()
            .click();
        await host.waitForTimeout(1200);
    }

    // the slow mode, on
    const slowMode = host.getByRole('checkbox', { name: /Slow Mode \(beta\)/ });
    await slowMode.scrollIntoViewIfNeeded();
    await slowMode.click();
    await host.getByRole('slider', { name: 'Wait per click' }).waitFor();
    await host.waitForTimeout(800);
    await host.getByTestId('slow-mode-settings').scrollIntoViewIfNeeded();
    const settingsBox = await host.getByTestId('slow-mode-settings').boundingBox();
    await shot(host, 'lobby-slow-mode', {
        clip: { x: Math.max(0, settingsBox.x - 20), y: Math.max(0, settingsBox.y - 260), width: Math.min(560, 1440 - settingsBox.x + 20), height: Math.min(1000, settingsBox.height + 300) },
    });
    await shot(host, 'lobby-full');

    // the game
    await host.getByRole('button', { name: 'Mark as ready' }).click();
    await host.getByRole('button', { name: /Start Game/i }).click();
    await host.waitForURL('**/GameBoard*', { timeout: 60000 });
    await host.waitForTimeout(3000);

    const clickIfShown = async (name) => {
        const button = host.getByRole('button', { name, exact: true });
        if (await button.count() > 0 && await button.first().isVisible() && await button.first().isEnabled()) {
            await button.first().click();
            return true;
        }
        return false;
    };

    // the initiative and the mulligan, up to choosing resources
    for (let step = 0; step < 60; step++) {
        if (await clickIfShown('Yourself') || await clickIfShown('Keep')) {
            await host.waitForTimeout(2500);
            continue;
        }
        if (await host.getByText(/Select 2 cards to resource/).count() > 0) {
            break;
        }
        await host.waitForTimeout(1000);
    }
    await host.mouse.click(345, 930);
    await host.waitForTimeout(600);
    await host.mouse.click(440, 930);
    await host.waitForTimeout(600);
    await host.getByText('Confirm Resources').click();
    await host.waitForTimeout(1500);

    // the in-game settings: the slow mode for the host, and the player's own arrows, turned on
    await host.getByRole('button', { name: 'game menu' }).click();
    await host.getByRole('menuitem').first()
        .click();
    await host.waitForTimeout(1200);
    const slowModeHeading = host.getByRole('heading', { name: 'Slow Mode' });
    if (await slowModeHeading.count() > 0) {
        await slowModeHeading.scrollIntoViewIfNeeded();
        await host.waitForTimeout(400);
    }
    await shot(host, 'ingame-current-game');
    await host.getByRole('tab', { name: 'Accessibility' }).click();
    await host.waitForTimeout(600);
    await host.getByRole('checkbox').first()
        .click();
    await host.waitForTimeout(400);
    await shot(host, 'ingame-accessibility');
    await host.locator('svg[data-testid="CloseOutlinedIcon"]').first()
        .click();
    await host.waitForTimeout(800);

    // the bots play; Han passes on each turn. Save a board screenshot whenever a bot's pick or a number is drawn,
    // at most one every 700 ms
    let saved = 0;
    let lastShot = 0;
    const started = Date.now();
    while (Date.now() - started < 240000 && saved < 40) {
        if (await clickIfShown('Pass')) {
            await host.waitForTimeout(300);
            continue;
        }
        // in Twin Suns a player cannot pass while a counter is unclaimed: claim one instead
        // the Plan counter: a card from Han's hand to the bottom of their deck
        if (await host.getByText(/Choose a card from your hand/).count() > 0) {
            const handCard = await host.evaluate(() => {
                const image = Array.from(document.querySelectorAll('img')).find((img) => img.getBoundingClientRect().top > 860);
                const box = image?.getBoundingClientRect();
                return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
            });
            if (handCard) {
                await host.mouse.click(handCard.x, handCard.y);
            }
            await host.waitForTimeout(500);
            await clickIfShown('Done');
            await host.waitForTimeout(300);
            continue;
        }
        const claim = host.locator('button[aria-haspopup="menu"]').first();
        if (await claim.count() > 0 && await claim.isVisible() && await claim.isEnabled()) {
            await claim.click();
            await host.waitForTimeout(500);
            let claimed = false;
            for (const counter of ['Blast', 'Initiative', 'Plan']) {
                const option = host.locator('[role="menuitem"]', { hasText: counter });
                if (await option.count() > 0 && await option.first().isEnabled()) {
                    await option.first().click();
                    claimed = true;
                    break;
                }
            }
            if (!claimed) {
                console.log('no counter to claim');
            }
            await host.waitForTimeout(300);
            continue;
        }
        for (const counter of ['Claim Initiative', 'Claim Plan', 'Claim Blast']) {
            if (await clickIfShown(counter)) {
                break;
            }
        }
        await clickIfShown('Yourself');
        const drawn = await host.evaluate(() => ({
            picks: document.querySelectorAll('[data-testid="clarity-pick"]').length,
            pops: document.querySelectorAll('[data-testid="clarity-pop"]').length,
            arrows: document.querySelectorAll('[data-testid="clarity-arrows"] g').length,
            marks: document.querySelectorAll('[data-clarity-mark="true"]').length,
        }));
        if (drawn.picks + drawn.pops > 0 && Date.now() - lastShot > 700) {
            saved++;
            lastShot = Date.now();
            await host.mouse.move(5, 995);
            const seconds = ((Date.now() - started) / 1000).toFixed(1);
            await shot(host, `board-${String(saved).padStart(2, '0')}-t${seconds}-p${drawn.picks}-n${drawn.pops}-a${drawn.arrows}-m${drawn.marks}`);
        } else {
            await host.waitForTimeout(150);
        }
    }
    await shot(host, 'board-end');
    fs.writeFileSync(path.join(outDir, 'clarity.log'), clarityLog.join('\n'));
    await browser.close();
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
