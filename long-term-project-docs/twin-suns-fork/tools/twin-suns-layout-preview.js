// Screenshots of the Twin Suns tables from the engine's captured states (test/stateCaptures/render/): three players
// with copies of their units added, four players, and the house rules' table on player2's turn, at 1440x1000 and
// 1280x720. Needs only the client (npm run dev, :3000), whose development-only /BoardPreview page draws a game state
// from localStorage.
//
//   node twin-suns-layout-preview.js [outDir] [suffix]
//
// The suffix is added to each file name, so a run before a change and one after it can sit side by side.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = process.argv[2] ?? '.';
const suffix = process.argv[3] ? `-${process.argv[3]}` : '';
const capture = (name) => JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../../test/stateCaptures/render/${name}.json`), 'utf8'));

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

(async () => {
    const browser = await chromium.launch();
    const preview = async (name, state, connectedPlayer, viewport = { width: 1440, height: 1000 }) => {
        const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
        await context.addInitScript((stored) => {
            window.localStorage.setItem('boardPreview', stored);
            window.localStorage.setItem('sidebarState', 'true');
        }, JSON.stringify({ state, connectedPlayer }));
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log(`${name}: page error:`, error.message.split('\n')[0]));
        await page.goto('http://localhost:3000/BoardPreview', { waitUntil: 'networkidle' });
        await page.waitForTimeout(3000);
        // the mouse is moved off the board, so no card preview is open in the screenshot
        await page.mouse.move(viewport.width - 140, viewport.height - 10);
        await page.screenshot({ path: path.join(outDir, `${name}${suffix}.png`) });
        await context.close();
    };

    const threePlayers = withExtraUnits(capture('twinSunsBoard3p.player1'), {
        111: { groundArena: 2, spaceArena: 1 },
        222: { groundArena: 3 },
        333: { spaceArena: 3 },
    });
    await preview('01-three-players', threePlayers, '111');
    await preview('02-four-players', capture('twinSunsBoard.player1'), '111');
    await preview('03-house-rules-your-turn', capture('twinSunsHouseRules.player2'), '222');
    await preview('04-four-players-1280x720', capture('twinSunsBoard.player1'), '111', { width: 1280, height: 720 });
    await preview('05-house-rules-your-turn-1280x720', capture('twinSunsHouseRules.player2'), '222', { width: 1280, height: 720 });
    await browser.close();
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
