// Screenshots of the three-player table (the connected player's seat across the bottom) and of the -1 / +1 buttons of a
// damage distribution, drawn from the engine's captured three-player state (test/stateCaptures/render/twinSunsBoard3p)
// with copies of its units added, and for the distribution, a distribute prompt put in place of player1's action window.
// Needs only the client (npm run dev, :3000), whose development-only /BoardPreview page draws a game state from localStorage.
//
//   node twin-suns-distribute-preview.js [outDir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = process.argv[2] ?? '.';
const capture = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../test/stateCaptures/render/twinSunsBoard3p.player1.json'), 'utf8'));

// a busier board: copies of each player's units, each with its own uuid
const withExtraUnits = (state, copies) => {
    const next = JSON.parse(JSON.stringify(state));
    for (const [playerId, player] of Object.entries(next.players)) {
        for (const arena of ['groundArena', 'spaceArena']) {
            const units = player.cardPiles[arena];
            if (units.length === 0) {
                continue;
            }
            const extra = copies[playerId]?.[arena] ?? 0;
            for (let i = 0; i < extra; i++) {
                units.push({ ...units[0], uuid: `${units[0].uuid}-copy-${i}` });
            }
        }
    }
    return next;
};

// player1 distributing damage: only the units in `selectableOf` can be chosen
const distributing = (state, type, selectableOf) => {
    const next = JSON.parse(JSON.stringify(state));
    for (const [playerId, player] of Object.entries(next.players)) {
        for (const arena of ['groundArena', 'spaceArena']) {
            for (const unit of player.cardPiles[arena]) {
                unit.selectable = selectableOf.includes(playerId);
            }
        }
        player.base.selectable = type === 'distributeIndirectDamage' && selectableOf.includes(playerId);
        for (const leader of player.leaders ?? []) {
            leader.selectable = false;
        }
        for (const card of player.cardPiles.hand ?? []) {
            card.selectable = false;
        }
    }
    next.players['111'].promptState = {
        ...next.players['111'].promptState,
        menuTitle: 'Distribute 3 damage among targets',
        promptTitle: 'Preview',
        buttons: [{ text: 'Done', arg: 'done', command: 'statefulPromptResults' }],
        promptType: 'distributeAmongTargets',
        distributeAmongTargets: { type, amount: 3, isIndirectDamage: type === 'distributeIndirectDamage', canDistributeLess: false },
    };
    return next;
};

(async () => {
    const browser = await chromium.launch();
    const preview = async (name, state, viewport = { width: 1440, height: 1000 }) => {
        const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
        await context.addInitScript((stored) => {
            window.localStorage.setItem('boardPreview', stored);
            window.localStorage.setItem('sidebarState', 'true');
        }, JSON.stringify({ state, connectedPlayer: '111' }));
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log(`${name}: page error:`, error.message.split('\n')[0]));
        await page.goto('http://localhost:3000/BoardPreview', { waitUntil: 'networkidle' });
        await page.waitForTimeout(3000);
        await page.mouse.move(1300, viewport.height - 10);
        await page.screenshot({ path: path.join(outDir, `${name}.png`) });
        const adjusters = await page.locator('button', { hasText: '+1' }).count();
        console.log(name, 'adjusters:', adjusters);
        await context.close();
    };

    const busy = withExtraUnits(capture, {
        111: { groundArena: 3, spaceArena: 2 },
        222: { groundArena: 5 },
        333: { spaceArena: 6 },
    });
    await preview('01-three-players', capture);
    await preview('02-three-players-busy', busy);
    await preview('03-distribute-damage-to-opponents', distributing(busy, 'distributeDamage', ['222', '333']));
    await preview('04-indirect-damage-to-own-units', distributing(busy, 'distributeIndirectDamage', ['111']));
    await preview('05-distribute-damage-smaller-window', distributing(busy, 'distributeDamage', ['222', '333']), { width: 1280, height: 720 });
    await browser.close();
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
