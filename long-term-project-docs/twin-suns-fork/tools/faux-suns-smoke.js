// Faux Suns (1v1 Twin Suns) browser smoke test. Needs engine (npm run dev, :9500) and client (:3000) running.
// Run from a scratch dir: node faux-suns-smoke.js  -> two anonymous players create/join a Faux Suns lobby with test decks,
// play setup to the action phase, and the active player claims Blast. Screenshots are written to the cwd.
// Hard-coded click coordinates assume a 1440x1000 viewport.
const { chromium } = require('playwright');

const btns = (p) => p.$$eval('button', (els) => els.filter((e) => !e.disabled).map((e) => e.innerText.trim())
    .filter(Boolean));
const click = (p, name) => p.getByRole('button', { name, exact: true }).first()
    .click()
    .then(() => p.waitForTimeout(900));
async function handCards(p) { // card boxes in the bottom tray
    const boxes = await p.locator('img').evaluateAll((els) => els.map((e, i) => {
        const r = e.getBoundingClientRect(); return { i, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
    }));
    return boxes.filter((b) => b.y > 860 && b.h > 60 && b.x > 300 && b.x < 1150);
}
(async () => {
    const b = await chromium.launch();
    const mk = async () => {
        const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await ctx.newPage(); await p.goto('http://localhost:3000', { waitUntil: 'networkidle' }); await p.waitForTimeout(2000); return p;
    };
    const a = await mk();
    await a.getByText('CREATE LOBBY').click(); await a.waitForTimeout(800);
    await a.locator('[role="combobox"]').nth(3)
        .click(); await a.waitForTimeout(400);
    await a.locator('[role="option"]', { hasText: 'Faux Suns' }).click(); await a.waitForTimeout(400);
    await a.getByRole('button', { name: 'Create Game With Test Deck' }).click(); await a.waitForURL('**/lobby'); await a.waitForTimeout(2000);
    const c = await mk();
    await c.getByRole('button', { name: 'Join' }).first()
        .click(); await c.waitForURL('**/lobby'); await c.waitForTimeout(2000);
    await c.getByRole('button', { name: 'Load Test Deck' }).click(); await c.waitForTimeout(2500);
    for (const p of [a, c]) {
        await p.getByRole('button', { name: /ready/i }).first()
            .click(); await p.waitForTimeout(800);
    }
    await a.getByRole('button', { name: /start/i }).first()
        .click();
    await a.waitForURL('**/GameBoard'); await c.waitForURL('**/GameBoard'); await a.waitForTimeout(4000);
    const players = [a, c];
    for (let step = 0; step < 25; step++) {
        let acted = false;
        for (const p of players) {
            const l = await btns(p);
            const opt = ['Yourself', 'Keep', 'Keep Hand', 'Do Not Mulligan', 'Don\'t Mulligan', 'No'].find((t) => l.includes(t));
            if (opt) {
                await click(p, opt); acted = true; continue;
            }
            if (await p.getByText('Select 2 cards to resource').count()) {
                for (const x of [345, 435]) {
                    await p.mouse.click(x, 930); await p.waitForTimeout(500);
                }
                await p.mouse.click(1040, 942); await p.waitForTimeout(1200); acted = true;
            }
        }
        if (!acted) {
            break;
        }
    }
    await a.waitForTimeout(1500);
    console.log('A', await btns(a)); console.log('C', await btns(c));
    await a.screenshot({ path: 'fs-action-a.png' }); await c.screenshot({ path: 'fs-action-c.png' });
    for (const p of players) {
        const l = await btns(p); if (l.some((t) => t.startsWith('Claim'))) {
            await p.getByRole('button', { name: /^Claim/ }).first()
                .click(); await p.waitForTimeout(700);
            await p.screenshot({ path: 'fs-claim-menu.png' });
            const opts = await p.$$eval('[role="menuitem"], button', (els) => els.map((e) => e.innerText.trim()).filter(Boolean)); console.log('menu', opts);
            await p.getByText('Blast', { exact: true }).last()
                .click(); await p.waitForTimeout(2000);
            await p.screenshot({ path: 'fs-after-blast.png' }); console.log('after', await btns(p));
            const other = players.find((x) => x !== p); await other.screenshot({ path: 'fs-after-blast-other.png' }); console.log('other', await btns(other));
            break;
        }
    }
    await b.close();
})();
