// Screenshots of the Twin Suns board drawn from the engine's captured states (test/stateCaptures/render/twinSunsBoard*),
// for the situations a short live game does not reach: an eliminated player, and a shared victory. Needs only the client
// (npm run dev, :3000), whose development-only /BoardPreview page draws a game state from localStorage.
//
//   node twin-suns-preview.js [outDir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = process.argv[2] ?? '.';
const captures = path.resolve(__dirname, '../../../test/stateCaptures/render');
const capture = (participant, name = 'twinSunsBoard') => JSON.parse(fs.readFileSync(path.join(captures, `${name}.${participant}.json`), 'utf8'));

(async () => {
    const browser = await chromium.launch();

    const preview = async (name, boardPreview) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await context.addInitScript((stored) => {
            window.localStorage.setItem('boardPreview', stored);
            // the chat drawer open, as in a live game
            window.localStorage.setItem('sidebarState', 'true');
        }, JSON.stringify(boardPreview));
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log(`${name}: page error:`, error.message.split('\n')[0]));
        await page.goto('http://localhost:3000/BoardPreview', { waitUntil: 'networkidle' });
        await page.waitForTimeout(2500);
        await page.mouse.move(1300, 990);
        await page.screenshot({ path: path.join(outDir, `${name}.png`) });
        await context.close();
    };

    // player1 after eliminating player2: player3 holds Plan, and it is player4's turn
    await preview('10-preview-after-elimination-player1', { state: capture('player1'), connectedPlayer: '111' });
    // the eliminated player
    await preview('11-preview-eliminated-player2', { state: capture('player2'), connectedPlayer: '222' });
    // a spectator, who sees every player by seat
    await preview('12-preview-spectator', { state: capture('spectator'), isSpectator: true });
    // the same board if the game had ended with player1 and player4 tied for the most base HP (CR 12.7)
    await preview('13-preview-shared-victory', { state: { ...capture('player1'), winners: ['player1', 'player4'] }, connectedPlayer: '111' });

    // a three-player game, with the bottom right quarter empty
    await preview('14-preview-three-players', { state: capture('player1', 'twinSunsBoard3p'), connectedPlayer: '111' });

    await browser.close();
})();
