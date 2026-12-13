// Screenshots of two Twin Suns prompts, drawn from the engine's control captures (test/stateCaptures/controls): choosing
// another player's Credit token from their seat (Arvel Skeen), and choosing 2 players by name (Count Dooku, Offering Aid).
// Needs only the client (npm run dev, :3000), whose development-only /BoardPreview page draws a game state from
// localStorage, and opens the connected player's menu prompt with `openPrompt`.
//
//   node twin-suns-prompts-preview.js [outDir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = process.argv[2] ?? '.';
fs.mkdirSync(outDir, { recursive: true });
const controls = path.resolve(__dirname, '../../../test/stateCaptures/controls');
const chain = (name) => JSON.parse(fs.readFileSync(path.join(controls, `${name}.json`), 'utf8')).steps;

(async () => {
    const browser = await chromium.launch();

    const open = async (name, boardPreview) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await context.addInitScript((stored) => window.localStorage.setItem('boardPreview', stored), JSON.stringify(boardPreview));
        const page = await context.newPage();
        page.on('pageerror', (error) => console.log(`${name}: page error:`, error.message.split('\n')[0]));
        await page.goto('http://localhost:3000/BoardPreview', { waitUntil: 'networkidle' });
        await page.waitForTimeout(2500);
        await page.mouse.move(1300, 990);
        return { page, context };
    };
    const shot = async (page, name) => {
        await page.screenshot({ path: path.join(outDir, `${name}.png`) });
        console.log('saved', name);
    };

    // Arvel Skeen: player3's Credits button glows, as its tokens can be chosen; clicking it opens them
    const [, chooseCredit] = chain('twin-suns-defeat-credit');
    const credit = await open('credit', { state: chooseCredit.state, connectedPlayer: '111' });
    await shot(credit.page, '01-credits-selectable-in-a-seat');
    await credit.page.getByTestId('twin-suns-credits-333').click();
    await credit.page.waitForTimeout(800);
    await shot(credit.page, '02-credits-opened');
    await credit.context.close();

    // Count Dooku: every player by name, then Done once 2 are selected
    const [, nothingSelected, , , , twoSelected] = chain('twin-suns-choose-players');
    for (const [name, step] of [['03-choose-2-players', nothingSelected], ['04-choose-2-players-selected', twoSelected]]) {
        const picker = await open(name, { state: step.state, connectedPlayer: '111', openPrompt: true });
        await shot(picker.page, name);
        await picker.context.close();
    }

    await browser.close();
})();
