/* eslint no-console:0 */
/**
 * The card audit's list (../CARD-AUDIT.md): each card's printed text beside its ability code, for reading them together.
 *
 *   node long-term-project-docs/twin-suns-fork/tools/card-audit-list.js [--group A|B|C] [--text <regex>] [--code <regex>]
 *       [--not-code <regex>] [--names a,b,c] [--unchecked] [--count]
 *
 * Run it from the repository's folder, after a build (it reads test/json/). Group A: the text names other players, bases,
 * decks or a card's controller or owner. B: only "enemy", "friendly" or "you control". C: neither. `--unchecked` leaves
 * out the cards that already have a verdict in card-audit-verdicts.json.
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

const groupA = /opponent|each player|a player|any player|another player|other player|players|its controller|its owner|their controller|their owner|defending player|that player|a deck|a discard|a hand|a base|bases|initiative/i;
const groupB = /enemy|friendly|you control/i;

function walk(folder) {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
        (entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]));
}

/** The class body from its first setup method on, without the parts every card shares */
function abilityCode(source) {
    const start = source.search(/\n {4}(public|protected|private)[^\n]*(setup|constructor)/);
    return (start < 0 ? source : source.slice(start + 1))
        .replace(/\r/g, '')
        .replace(/abilityHelper|AbilityHelper/g, 'AH')
        .replace(/AH\.immediateEffects/g, 'IE')
        .replace(/AH\.ongoingEffects/g, 'OE')
        .replace(/ {4}/g, ' ')
        .replace(/(public|protected) override (setup\w+)\([^)]*\)(: void)?/g, '$2')
        .replace(/\n\s*\n/g, '\n')
        .trim();
}

const codeByName = new Map();
for (const file of walk('server/game/cards').filter((name) => name.endsWith('.ts'))) {
    const source = fs.readFileSync(file, 'utf8');
    const name = source.match(/internalName: '([^']+)'/)?.[1];
    if (name) {
        codeByName.set(name, { file: file.replace(/\\/g, '/').replace('server/game/cards/', ''), code: abilityCode(source), source });
    }
}

const verdictsFile = path.join(__dirname, 'card-audit-verdicts.json');
const verdicts = fs.existsSync(verdictsFile) ? JSON.parse(fs.readFileSync(verdictsFile, 'utf8')) : {};
const names = option('--names')?.split(',');

const cards = fs.readdirSync('test/json/Card')
    .map((file) => [JSON.parse(fs.readFileSync(`test/json/Card/${file}`, 'utf8'))].flat()[0])
    .filter((card) => codeByName.has(card.internalName))
    .map((card) => {
        const text = [card.text, card.deployBox, card.epicAction, card.pilotText].filter(Boolean).join('\n // ');
        const plain = text.replace(/\([^)]*\)/g, '');
        const group = groupA.test(plain) ? 'A' : groupB.test(plain) ? 'B' : 'C';
        return { name: card.internalName, text: text.replace(/<\/?[a-z]+>/g, ' '), group, ...codeByName.get(card.internalName) };
    })
    .filter((card) => (!option('--group') || card.group === option('--group')) &&
      (!option('--text') || new RegExp(option('--text'), 'i').test(card.text)) &&
      (!option('--code') || new RegExp(option('--code')).test(card.source)) &&
      (!option('--not-code') || !new RegExp(option('--not-code')).test(card.source)) &&
      (!names || names.includes(card.name)) &&
      (!args.includes('--unchecked') || !verdicts[card.name]))
    .sort((left, right) => left.file.localeCompare(right.file));

if (args.includes('--count')) {
    console.log(cards.length);
} else {
    for (const card of cards) {
        console.log(`#### ${card.name}  [${card.file}]\n"${card.text.replace(/\n/g, ' ')}"\n${card.code}\n`);
    }
}
