// Sealed and Draft with friends, each in a browser of their own. Needs the engine and the client as twin-suns-bots-lobby.js
// does (a self-hosted server with bots, :9500 and :3000).
//
//   node limited-friends.js sealed|draft|swiss|bracket [outDir]
//
// Playwright comes with the client (NODE_PATH=<client>/node_modules). BROWSER=msedge or chrome uses the browser that is
// installed on the computer, where Playwright's own has not been downloaded.
//
// sealed: Alice opens a table and Ben joins it by the invite link. They tear their packs open, take the suggested decks,
// and Alice asks Ben for a game, which starts for both. Ben concedes, both go back to their decks, and Alice plays a bot.
// draft: Alice, Ben and Cleo draft a few cards; Cleo's browser closes and a bot picks for her; Ben leaves.
// swiss: Alice, Ben and Cleo open Sealed packs without any bots, and play the first of three rounds: one has no opponent.
// bracket: Alice and Ben draft all their cards between the two of them, and play the final.
// With an engine that has a catalogue of alternate arts (CARD_ART_CATALOGUE), stand-ins are shown for their pictures.
// Screenshots along the way, and an error (exit 1) if anything does not come about.
const { chromium } = require('playwright');
const path = require('path');

const playUrl = 'http://localhost:3000';
const [, , kind = 'sealed', outDir = '.'] = process.argv;
const startedAt = Date.now();
const say = (text) => console.log(`${((Date.now() - startedAt) / 1000).toFixed(1)}s ${kind}: ${text}`);

const shot = async (page, name) => {
    await page.screenshot({ path: path.join(outDir, `limited-${kind}-${name}.jpg`), quality: 80 });
    say(`saved ${name}`);
};
const click = (page, name) => page.getByRole('button', { name }).first()
    .click({ timeout: 20000 });

/** A picture in place of an alternate art, which only the deployed server has: it says which it is */
function standInFor(url) {
    const [, family] = url.match(/([a-z]+)-\d+[^/]*$/);
    const [width, height] = family === 'showcase' ? [560, 400] : [400, 560];
    const [light, dark] = { showcase: ['#ffd76a', '#5a2a00'], prestige: ['#e6c8ff', '#2a0a52'] }[family] ?? ['#bfe9ff', '#06304a'];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#g)"/>
        <text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="52" text-anchor="middle">${family} art</text></svg>`;
}

/** A person with a browser of their own, at the address given */
async function comeAsync(browser, nickname, url) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
    await context.route('**/card-art/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: standInFor(route.request().url()) }));
    const page = await context.newPage();
    page.on('pageerror', (error) => say(`${nickname}'s page error: ${error.message.split('\n')[0]}`));
    await page.goto(url);
    await page.getByLabel('Nickname').fill(nickname);
    await click(page, 'Continue');
    return page;
}

/** Alice's table, and the link to it */
async function openTableAsync(browser, name) {
    const alice = await comeAsync(browser, 'Alice', `${playUrl}/limited`);
    await click(alice, `${name} with friends`);
    await click(alice, 'Copy invite link');
    const link = await alice.evaluate(() => navigator.clipboard.readText());
    say(`invited to ${link}`);
    return { alice, link };
}

async function playSealedAsync(browser) {
    const { alice, link } = await openTableAsync(browser, 'Sealed');
    const ben = await comeAsync(browser, 'Ben', link);
    await ben.getByText('Alice starts when everyone is here.').waitFor();
    await alice.getByText('Ben', { exact: true }).waitFor();
    await shot(alice, 'waiting');
    await click(alice, 'Start with 6 bots');
    await ben.getByRole('heading', { name: 'Pack 1 of 6' }).waitFor();

    await alice.waitForTimeout(500);
    await shot(alice, 'pack');
    // the pack floats, so it never holds still for an ordinary click
    await alice.getByTestId('booster-pack').click({ force: true });
    await alice.waitForTimeout(430);
    await shot(alice, 'tearing');
    await alice.waitForTimeout(900);
    await shot(alice, 'dealing');
    await alice.waitForTimeout(2500);
    await shot(alice, 'opened');
    let hasPull = false;
    for (let pack = 2; pack <= 6; pack++) {
        await click(alice, 'Open next pack');
        // the first pack with a special printing in it, once all of it is dealt
        if (!hasPull && await alice.getByText(/^You found/).waitFor({ timeout: 2500 })
            .then(() => true, () => false)) {
            hasPull = true;
            await alice.waitForTimeout(3000);
            await shot(alice, 'pull');
        }
    }
    await click(alice, 'Build my deck');
    await click(ben, 'Skip to my deck');
    for (const page of [alice, ben]) {
        await click(page, 'Suggest a deck');
        await page.getByRole('button', { name: 'My deck (30 of 30)' }).waitFor();
    }
    await alice.waitForTimeout(1500);
    await shot(alice, 'deck');
    await click(alice, 'Play it');
    await shot(alice, 'play');
    await click(alice, 'Ask to play Ben');
    await alice.getByText('You asked Ben for a game').waitFor();
    await ben.getByText('Alice wants to play you').waitFor();
    await shot(ben, 'asked');
    await click(ben, 'Play Alice');
    await Promise.all([alice, ben].map((page) => page.waitForURL('**/GameBoard', { timeout: 30000 })));
    say('both are at the board');
    await ben.waitForTimeout(2500);
    await shot(ben, 'board');

    // Ben gives up, and both go back to their decks
    await concedeAsync(ben);
    await alice.getByRole('button', { name: 'Back to my deck' }).waitFor();
    await alice.waitForTimeout(800);
    await shot(alice, 'won');
    for (const page of [alice, ben]) {
        await click(page, 'Back to my deck');
        await page.getByRole('button', { name: 'My deck (30 of 30)' }).waitFor();
    }
    await alice.getByText('Your record: 1 win, 0 losses').waitFor();
    await ben.getByText('Your record: 0 wins, 1 loss').waitFor();
    await alice.waitForTimeout(1500);
    await shot(alice, 'back');

    await click(alice, 'Play it');
    await click(alice, /^Play .*\(bot\)/);
    await alice.waitForURL('**/GameBoard', { timeout: 30000 });
    say('Alice plays a bot');
    await concedeAsync(alice);
    await click(alice, 'Reset Game/Quick Rematch');
    await alice.getByRole('button', { name: 'Back to my deck' }).waitFor({ state: 'detached' });
    say('and again, with the same decks');
}

/** Concedes from the game's own menu */
async function concedeAsync(page) {
    await click(page, 'game menu');
    await page.getByRole('menuitem', { name: 'Concede game' }).click();
    await page.getByRole('button', { name: /^(Confirm|Yes|Concede)/i }).click();
}

async function draftAsync(browser) {
    const { alice, link } = await openTableAsync(browser, 'Draft');
    const [ben, cleo] = [await comeAsync(browser, 'Ben', link), await comeAsync(browser, 'Cleo', link)];
    await alice.getByText('Cleo', { exact: true }).waitFor();
    await click(alice, 'Start with 5 bots');

    const pickAsync = async (page) => {
        const pack = page.getByTestId('draft-pack');
        await pack.waitFor({ timeout: 20000 });
        await pack.getByRole('button', { name: /^Choose/ }).first()
            .dblclick();
    };
    await alice.getByTestId('draft-pack').waitFor();
    await alice.waitForTimeout(1200);
    await shot(alice, 'leaders');
    await pickAsync(alice);
    await alice.getByText('Waiting for').first()
        .waitFor();
    await shot(alice, 'waiting');
    await Promise.all([ben, cleo].map(pickAsync));
    for (let pick = 2; pick <= 5; pick++) {
        await alice.getByText(pick <= 3 ? `Leaders: pick ${pick} of 3` : `Pack 1 of 3: pick ${pick - 3}`).waitFor();
        await Promise.all([alice, ben, cleo].map(pickAsync));
    }
    await alice.getByText('Pack 1 of 3: pick 3').waitFor();
    await alice.waitForTimeout(700);
    await shot(alice, 'cards');

    await cleo.context().close();
    await Promise.all([alice, ben].map(pickAsync));
    say('Cleo has closed her browser');
    await alice.getByRole('button', { name: 'Let a bot pick for Cleo' }).waitFor({ timeout: 40000 });
    await shot(alice, 'away');
    await click(alice, 'Let a bot pick for Cleo');
    await alice.getByText('Pack 1 of 3: pick 4').waitFor();
    await click(ben, 'New event');
    await click(ben, 'Leave');
    await ben.getByRole('button', { name: 'Draft with friends' }).waitFor();
    await pickAsync(alice);
    await alice.getByText('Pack 1 of 3: pick 5').waitFor();
    say('the draft goes on with bots for both');
}

/** Opens the packs and takes the deck suggested */
async function buildDeckAsync(page) {
    if (kind === 'swiss') {
        await click(page, 'Skip to my deck');
    }
    await click(page, 'Suggest a deck');
    await page.getByRole('button', { name: 'My deck (30 of 30)' }).waitFor();
    await click(page, 'Play your match');
}

/** One asks the other for their match, who loses it, and both go back to the table */
async function playMatchAsync(winner, loser, winnerName, loserName) {
    await click(winner, `Ask to play ${loserName}`);
    await loser.getByText(`${winnerName} is ready for your match`).waitFor();
    await click(loser, `Play ${winnerName}`);
    await Promise.all([winner, loser].map((page) => page.waitForURL('**/GameBoard', { timeout: 30000 })));
    await concedeAsync(loser);
    for (const page of [winner, loser]) {
        await click(page, 'Back to my deck');
        await page.getByRole('button', { name: 'My deck (30 of 30)' }).waitFor();
        await page.getByRole('button', { name: /^Play/ }).first()
            .click();
    }
}

async function playSwissAsync(browser) {
    const { alice, link } = await openTableAsync(browser, 'Sealed');
    const people = { Alice: alice, Ben: await comeAsync(browser, 'Ben', link), Cleo: await comeAsync(browser, 'Cleo', link) };
    await alice.getByText('Cleo', { exact: true }).waitFor();
    await click(alice, '4 players');
    await click(alice, 'No bots');
    await click(alice, 'Swiss');
    await people.Ben.getByText(/no bots\. Swiss/).waitFor();
    await alice.waitForTimeout(500);
    await shot(alice, 'table');
    await click(alice, 'Start with 3 players');
    await click(people.Ben, 'Skip to my deck');
    for (const name of ['Alice', 'Cleo']) {
        await click(people[name], 'Skip to my deck');
    }

    // whoever has no opponent sees that, and the others play
    const paired = [];
    for (const [name, page] of Object.entries(people)) {
        await click(page, 'Suggest a deck');
        await page.getByRole('button', { name: 'My deck (30 of 30)' }).waitFor();
        await page.getByRole('button', { name: /^Play/ }).first()
            .click();
        const status = await page.getByTestId('limited-tournament').getByRole('status')
            .innerText();
        say(`${name}: ${status}`);
        if (status.startsWith('Your match')) {
            paired.push([page, name]);
        } else {
            await shot(page, 'no-opponent');
        }
    }
    const [[winner, winnerName], [loser, loserName]] = paired;
    await winner.waitForTimeout(1000);
    await shot(winner, 'match');
    await playMatchAsync(winner, loser, winnerName, loserName);
    await winner.getByText('Swiss: Round 2 of 3').waitFor();
    await winner.waitForTimeout(1000);
    await shot(winner, 'round2');
}

async function playBracketAsync(browser) {
    const { alice, link } = await openTableAsync(browser, 'Draft');
    const ben = await comeAsync(browser, 'Ben', link);
    await alice.getByText('Ben', { exact: true }).waitFor();
    await click(alice, 'No bots');
    await click(alice, 'Bracket');
    await click(alice, 'Start with 2 players');

    // 3 leaders, then three packs of 14 cards or 15
    const draftAllAsync = async (page) => {
        let picks = 0;
        const [done, pack] = [page.getByRole('button', { name: 'Suggest a deck' }), page.getByTestId('draft-pack')];
        for (;;) {
            await done.or(pack).first()
                .waitFor({ timeout: 20000 });
            if (await done.isVisible()) {
                return picks;
            }
            const heading = await page.getByRole('heading', { name: /pick \d+/ }).innerText();
            await pack.getByRole('button', { name: /^Choose/ }).first()
                .dblclick();
            await page.waitForFunction((before) => ![...document.querySelectorAll('h2')].some(({ innerText }) => innerText === before), heading, { timeout: 20000 });
            picks++;
        }
    };
    say(`picks: ${(await Promise.all([alice, ben].map(draftAllAsync))).join(' and ')}`);
    await Promise.all([alice, ben].map(buildDeckAsync));
    await alice.waitForTimeout(800);
    await shot(alice, 'final');
    await playMatchAsync(alice, ben, 'Alice', 'Ben');
    await alice.getByText('You have won the bracket!').waitFor();
    await ben.getByText('Alice has won the bracket.').waitFor();
    await alice.waitForTimeout(1000);
    await shot(alice, 'champion');
}

(async () => {
    const browser = await chromium.launch({ channel: process.env.BROWSER });
    try {
        await { sealed: playSealedAsync, draft: draftAsync, swiss: playSwissAsync, bracket: playBracketAsync }[kind](browser);
        say('done');
    } catch (error) {
        const pages = browser.contexts().flatMap((context) => context.pages());
        await Promise.all(pages.map((page, index) => page.screenshot({ path: path.join(outDir, `limited-${kind}-failed-${index}.png`) }).catch(() => {})));
        say(`FAILED: ${error.message}`);
        process.exitCode = 1;
    } finally {
        await browser.close();
    }
})();
