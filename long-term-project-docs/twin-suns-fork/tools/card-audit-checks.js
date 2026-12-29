/* eslint no-console:0 */
/**
 * The card audit's word checks (../CARD-AUDIT.md): compares the words and numbers of each card's printed text with its
 * ability code and lists the cards where one has something the other lacks, for a person to read. A listed card isn't
 * necessarily wrong: the same rule can be written in many ways.
 *
 *   node long-term-project-docs/twin-suns-fork/tools/card-audit-checks.js            how many cards each check lists
 *   node long-term-project-docs/twin-suns-fork/tools/card-audit-checks.js <check> [--full]    those cards, --full with all their code
 *
 * Run it from the repository's folder, after a build (it reads test/json/).
 */
const fs = require('fs');
const path = require('path');

function walk(folder) {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
        (entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]));
}

/** What the code does: without imports, comments and the texts shown to players */
function plainCode(source) {
    return source
        .replace(/\r/g, '')
        .replace(/^import [^;]*;$/gm, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/\s\/\/ .*$/gm, '')
        .replace(/^\s*(title|contextTitle|activePromptTitle|effect|ongoingEffectDescription|name|waitingPromptTitle): .*(['`])[^\n]*\2.*$/gm, '')
        .replace(/getImplementationId\(\) \{[\s\S]*?\n {4}\}/, '');
}

const list = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const numberWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };

const constants = fs.readFileSync('server/game/core/Constants.ts', 'utf8');
const enumMembers = (name) => [...constants.match(new RegExp(`export enum ${name} \\{([\\s\\S]*?)\\n\\}`))[1].matchAll(/^\s*(\w+) = '((?:[^'\\]|\\.)+)'/gm)]
    .map(([, member, value]) => ({ member, value: value.replace(/\\/g, '') }));
const traits = enumMembers('Trait');
const aspects = enumMembers('Aspect');
const keywords = enumMembers('KeywordName');

/** A word as it may be printed: "bounty hunter", "BOUNTY HUNTER", "AT-ST" */
const wordPattern = (value) => new RegExp(`(?<![a-z])${value.replace(/[-_ ]/g, '[- ]?')}(?![a-z])`, 'i');

/** Each check gets a card's text without reminders (`text`) and its code (`code`), and returns what doesn't match, or nothing */
const checks = {
    /** The player may decline, though the text doesn't say "may" (or the reverse) */
    'optional-code': ({ text, code }) => !(/\bmay\b|up to|any number|either|unless|disclose|choose one|instead/i).test(text) &&
      list(code, /(optional: true|immediateEffects\.optional\(|canChooseNoCards: true|canChooseNoTargets: true|playerChoosingOptional)/g),
    'optional-text': ({ text, code }) => (/\b(you|they|that player|controller|opponent) may\b/i).test(text) &&
      !(/optional|canChooseNo|UpTo|canChooseFewer|chooseNothing|disclose|Pass|canPlay|playFrom|look|onlyIfYouDo|canDistributeLess|canAttack|MultiplePlayers|Unlimited|selectChoice|TargetMode\.Select|canBePlayed|search/i).test(code) && ['no way to decline'],

    /** "If you do" */
    'if-you-do-code': ({ text, code }) => (/ifYouDo/).test(code) && !(/if (you|they|he|she|it|that player|a player|no|your opponent) (do|does|did|don|doesn)|this way|if you can|when you do|if (you )?can.t|that much|unless/i).test(text) && ['ifYouDo'],
    'if-you-do-text': ({ text, code }) => (/if (you|they|that player|a player) (do|does|don.t|doesn.t)\b/i).test(text) && !(/ifYouDo|onlyIfYouDo|IfYouDo/).test(code) && ['no ifYouDo'],
    'then-code': ({ text, code }) => (/\bthen:/).test(code) && !(/\bthen\b|if (you|they|that|this|it|no)\b|this way|that (much|many|unit|card|player)|equal to/i).test(text) && ['then'],
    'then-text': ({ text, code }) => (/[.,] then,? /i).test(text) && !(/then:|sequential|ifYouDo|then\(/i).test(code) && ['no then'],

    /** Whose cards */
    'only-enemy': ({ text, code }) => (/RelativePlayer\.Opponent/).test(code) && !(/enemy|enemies|opponent|defending|defender|another player|other player/i).test(text) && list(code, /(.*RelativePlayer\.Opponent.*)/g),
    'only-friendly': ({ text, code }) => (/RelativePlayer\.Self/).test(code) && !(/friendly|\byour?\b|\bplay\b|attack with|resource|captor/i).test(text) && list(code, /(.*RelativePlayer\.Self.*)/g),

    /** What kind of card */
    'non-leader-text': ({ text, code }) => (/non-?leader/i).test(text) && !(/NonLeader|isLeader|BasicUnit|LeaderUnit/).test(code) && ['no non-leader check'],
    'non-leader-code': ({ text, code }) => (/NonLeader(Unit|Upgrade)?\b(?!Card)|isNonLeader/).test(code.replace(/NonLeaderUnitCard|INonLeaderUnit\w+/g, '')) && !(/non-?leader|token|captur|take control|upgrade/i).test(text) && ['non-leader only'],
    'leader-code': ({ text, code }) => (/CardType\.LeaderUnit|isLeaderUnit\(\)|WildcardCardType\.Leader/).test(code) && !(/leader/i).test(text) && ['leader check'],
    'token-text': ({ text, code }) => (/non-token|token unit|token upgrade/i).test(text) && !(/[tT]oken/).test(code) && ['no token check'],
    'unique-text': ({ text, code }) => (/\bunique\b/i).test(text) && !(/unique/i).test(code) && ['no unique check'],
    'arena-ground-text': ({ text, code }) => (/\bground (unit|units|arena)\b/i).test(text) && !(/GroundArena|zoneName ===? .*zoneName|\.zoneName/).test(code) && ['no ground check'],
    'arena-space-text': ({ text, code }) => (/\bspace (unit|units|arena)\b/i).test(text) && !(/SpaceArena|\.zoneName/).test(code) && ['no space check'],
    'arena-code': ({ text, code }) => (
        ((/GroundArena/).test(code) && !(/ground|arena/i).test(text)) || ((/SpaceArena/).test(code) && !(/space|arena/i).test(text))
    ) && ['arena check'],
    'same-arena-text': ({ text, code }) => (/(same|this unit's|its|that|attached unit's|chosen unit's) arena|same arena/i).test(text) && !(/zoneName|arena/i).test(code) && ['no arena check'],
    'base-text': ({ text, code }) => (/unit or base|base or unit|units? and(\/or)? bases?|\b(to|from) (a|an enemy|any) base\b/i).test(text) && !(/Base/).test(code.replace(/BaseCard/g, '')) && ['no base'],
    'base-code': ({ text, code }) => (/CardType\.Base/).test(code) && !(/\bbases?\b/i).test(text) && ['base check'],
    'other-text': ({ text, code }) => (/\b(another|other) (friendly|enemy|unit|units|ground|space|non|damaged|exhausted|unique|[A-Z][a-z]+ unit)/).test(text) &&
      !(/otherThan|!==? ?(context|ifYouDo\w*|then\w*|c|ctx)?\.?(source|card|target)|!== context\.|Other|other|dependsOn|=== context\.source|numUnits|length (>|>=) 1|getOther|!=/).test(code) && ['no "other" check'],
    'other-code': ({ text, code }) => (/otherThan|!== context\.source\b(?!\.)/).test(code) && !(/\bother|another|each|attached unit|this unit/i).test(text) && ['leaves itself out'],

    /** Adjectives */
    'damaged-text': ({ text, code }) => (/\b(un)?damaged (unit|friendly|enemy|ground|space|non)|\bis (un)?damaged/i).test(text) && !(/damage|Damage/).test(code) && ['no damage check'],
    'exhausted-text': ({ text, code }) => (/\bexhausted (unit|friendly|enemy|ground|space|resource|leader|non)|\bis exhausted|\bready (unit|friendly|enemy|ground|space|resource)s?\b|\bis ready\b/i).test(text) && !(/exhausted|ready|Ready|Exhaust/).test(code) && ['no exhausted or ready check'],
    'upgraded-text': ({ text, code }) => (/\bupgraded\b/i).test(text) && !(/isUpgraded|upgrades/).test(code) && ['no upgraded check'],

    /** Traits, aspects, keywords */
    'trait-code': ({ text, code }) => [...new Set(list(code, /(?<!TextHelper\.)\bTrait\.(\w+)/g))]
        .filter((member) => !wordPattern(traits.find((trait) => trait.member === member)?.value ?? member).test(text)),
    'trait-text': ({ rawText, code, source }) => traits
        .filter(({ value }) => !['item', 'force', 'plan', 'tactic', 'law', 'innate', 'gambit', 'trick', 'supply', 'learned', 'modification', 'condition', 'disaster'].includes(value))
        .filter(({ value }) => new RegExp(`(?<![A-Za-z])(non-)?${value.replace(/[-_ ]/g, '[- ]').replace(/(^|[^a-z])([a-z])/g, (_, before, letter) => before + letter.toUpperCase())}(?![A-Za-z'’])( unit| units| card| cards| leader|\\b)`).test(rawText) || new RegExp(`(?<![A-Za-z])${value.toUpperCase()}(?![A-Za-z])`).test(rawText))
        .filter(({ member }) => !new RegExp(`Trait\\.${member}\\b`).test(source) && !new RegExp(`${member}`).test(code))
        .map(({ value }) => value),
    'aspect-code': ({ rawText, code }) => [...new Set(list(code, /(?<!TextHelper\.)\bAspect\.(\w+)/g))].filter((member) => !new RegExp(member, 'i').test(rawText)),
    'aspect-text': ({ text, code, card }) => aspects
        .filter(({ member }) => new RegExp(`(?<![a-z])(non-\\[?)?${member}(?![a-z])`).test(text.replace(/Piloting \[[^\]]*\]|Smuggle \[[^\]]*\]/gi, '')) && !new RegExp(`Aspect\\.${member}`).test(code))
        .filter(() => card.types[0] !== 'base' || !(/ignor/i).test(text))
        .map(({ member }) => member),
    'keyword-code': ({ text, code }) => [...new Set(list(code, /\bKeywordName\.(\w+)/g))].filter((member) => !wordPattern(keywords.find((keyword) => keyword.member === member)?.value ?? member).test(text)),
    'keyword-text': ({ text, code }) => keywords
        .filter(({ value }) => new RegExp(`gains?( [A-Z][a-z]+( \\d)?,?( and)?)* ${value}\\b`, 'i').test(text))
        .filter(({ member }) => !new RegExp(`KeywordName\\.${member}|addGainKeyword|addPilotingGainKeyword`).test(code))
        .map(({ value }) => value),

    /** Numbers the text has and the code doesn't */
    'number-text': ({ text, code }) => {
        const said = text
            .replace(/Epic Action:[^.]*deploy this leader\.?/gi, '')
            .replace(/(Raid|Restore|Exploit) \d+/g, (keyword) => (new RegExp(`gains? [^.]*${keyword}`).test(text) ? keyword : ''))
            .replace(/(Piloting|Smuggle|Plot|Bounty) \[[^\]]*\]/gi, '');
        const inCode = new Set([...list(code, /(?<![\w.])-?(\d+)\b/g)]);
        const inText = new Set([...list(said, /(?<![\w])[–+-]?(\d+)\b/g), ...list(said, /\b(two|three|four|five|six|seven|eight)\b/gi).map((word) => String(numberWords[word.toLowerCase()]))]);
        return [...inText].filter((number) => !inCode.has(number) && number !== '0' &&
          !(number === '1' && (/amount|draw|discard|giveExperience|giveShield|giveAdvantage|Limit|limit|create|resource|exhaust|heal|damage/i).test(code)));
    },

    /** Numbers the code has and the text doesn't */
    'number-code': ({ rawText, code }) => {
        const inText = new Set([...list(rawText, /(?<![\w])[–+-]?(\d+)\b/g), ...list(rawText, /\b(one|two|three|four|five|six|seven|eight)\b/gi).map((word) => String(numberWords[word.toLowerCase()]))]);
        return [...new Set(list(code.replace(/\[\d+\]|slice\([^)]*\)|=== 0|> 0|length (>|===|>=|<|<=) \d/g, ''), /(?<![\w.'])-?(\d+)\b(?!['\w])/g))].filter((number) => !inText.has(number) && !['0', '1'].includes(number));
    },

    /** "N or less" and "N or more" */
    comparison: ({ text, code }) => [...text.replace(/Epic Action:[^.]*deploy this leader\.?/gi, '').matchAll(/(\d+) or (less|fewer|more)/gi)]
        .filter(([, number, direction]) => {
            const n = Number(number);
            return direction.toLowerCase() === 'more'
                ? !new RegExp(`>= ${n}\\b|> ${n - 1}\\b|< ${n}\\b|${n} <=|(min|Min)\\w*: ${n}`).test(code)
                : !new RegExp(`<= ${n}\\b|< ${n + 1}\\b|> ${n}\\b|${n} >=|(max|Max)\\w*: ${n}`).test(code);
        })
        .map(([whole]) => whole),

    /** How long */
    'phase-text': ({ text, code }) => (/for this phase/i).test(text) && !(/ThisPhase|untilEndOfPhase|forThisPhase|Phase/).test(code) && ['no phase duration'],
    'round-text': ({ text, code }) => (/for this round/i).test(text) && !(/ThisRound|Round/).test(code) && ['no round duration'],
    'attack-text': ({ text, code }) => (/for this attack/i).test(text) && !(/attackerLastingEffects|defenderLastingEffects|ThisAttack|initiateAttack|attack\(/).test(code) && ['no attack duration'],
    'phase-code': ({ text, code }) => (/forThisPhase/).test(code) && !(/phase/i).test(text) && ['lasts for the phase'],
    'round-code': ({ text, code }) => (/forThisRound/).test(code) && !(/round/i).test(text) && ['lasts for the round'],

    /** How often */
    'limit-text': ({ text, code }) => (/only once|once each (round|phase|game)|once per/i).test(text) && !(/limit|perRound|perPhase|perGame/i).test(code) && ['no limit'],
    'limit-kind': ({ text, code }) => ['Round', 'Phase', 'Game'].filter((kind) => (new RegExp(`per(Player)?(Per)?${kind}\\(`).test(code)) !== (new RegExp(`once each ${kind}|each ${kind}`, 'i').test(text)) && (/limit\./).test(code) && new RegExp(`per(Player)?(Per)?${kind}\\(`).test(code)),

    /** When */
    'when-played': ({ text, code }) => (/When Played/i).test(text) !== (/whenPlayed|WhenPlayed|onLeaderDeployed|onCardPlayed/).test(code) && !(/event/).test(code.slice(0, 200)) && [(/When Played/i).test(text) ? 'missing' : 'extra'],
    'on-attack': ({ text, code }) => (/On Attack/).test(text) !== (/onAttack\b|OnAttack/).test(code) && [(/On Attack/).test(text) ? 'missing' : 'extra'],
    'when-defeated': ({ text, code }) => (/When Defeated/i).test(text) !== (/whenDefeated|WhenDefeated/).test(code) && [(/When Defeated/i).test(text) ? 'missing' : 'extra'],
    'when-attack-ends': ({ text, code }) => (/When Attack Ends/i).test(text) !== (/WhenAttackEnds|onAttackEnd/).test(code) && !(/attack ends|attack has ended|completing this attack/i).test(text) && [(/When Attack Ends/i).test(text) ? 'missing' : 'extra'],
    bounty: ({ text, code }) => (/Bounty (–|—|-)/).test(text) !== (/[bB]ounty/).test(code) && ['Bounty'],

    /** Code that reads the wrong card or player, whatever the text says (../CARD-AUDIT.md, "For whoever writes or changes a card") */
    'compares-with-this': ({ code }) => list(code, /(.*(?:[!=]==|otherThan:) this\b(?!\.).*)/g),
    'event-source-controller': ({ card, code }) => card.types[0] === 'event' && list(code, /(.*\bsource\.controller\b.*)/g),
    'any-attack': ({ code }) => list(code, /(.*\bonAttack(?:End|Declared): \(\w*\) =>.*)/g),

    /** Costs in brackets */
    cost: ({ text, code }) => list(text, /\bAction \[([^\]]+)\]/g).flatMap((cost) => [
        ...((/exhaust/i).test(cost) && !(/exhaustSelf|exhaust/i).test(code) ? ['exhaust'] : []),
        ...list(cost, /(\d+) resource/gi).filter((amount) => !new RegExp(`abilityActivationResourceCost\\(${amount}`).test(code))
            .map((amount) => `${amount} resources`),
        ...((/defeat/i).test(cost) && !(/defeat/i).test(code) ? ['defeat'] : []),
        ...((/discard/i).test(cost) && !(/discard/i).test(code) ? ['discard'] : []),
        ...((/damage/i).test(cost) && !(/damage/i).test(code) ? ['damage'] : []),
        ...((/use the force/i).test(cost) && !(/useTheForce/).test(code) ? ['the Force'] : []),
    ]),

    /** What it does */
    'verb-text': ({ text, code }) => Object.entries({
        draw: [/\bdraws? (a|\d|that|up|cards)/i, /draw|Draw/],
        heal: [/\bheal/i, /heal|Heal|moveDamage/],
        exhaust: [/(?<!\[|, )\bexhaust (a|an|each|that|this|all|\d|up)/i, /xhaust/],
        ready: [/(?<!\bis |a )\bready (a|an|each|that|this|all|\d|up|it|him|her)\b/i, /eady/],
        capture: [/\bcaptures?\b/i, /apture/],
        defeat: [/(?<!be )\bdefeat (a|an|each|that|this|all|\d|up|it|him|her)\b/i, /efeat/],
        discard: [/\bdiscards? (a|\d|that|each|all|it|up)/i, /iscard/],
        shield: [/\bshield token/i, /hield/],
        experience: [/\bexperience token/i, /xperience/],
        advantage: [/\badvantage token/i, /dvantage/],
        credit: [/\bcredit token/i, /redit/],
        reveal: [/\breveals?\b/i, /eveal|disclose|displayCards|deckSearch|entersPlay|handleDrawnCards/i],
        return: [/\breturns? (a|an|it|that|this|each|up|\d)/i, /eturn|moveCard|moveTo/],
        control: [/\btakes? control/i, /ontrol/],
        initiative: [/\b(take|have|has) the initiative/i, /nitiative/],
    }).filter(([, [said, done]]) => said.test(text) && !done.test(code))
        .map(([verb]) => verb),
};

const cardsByName = new Map(fs.readdirSync('test/json/Card')
    .map((file) => [JSON.parse(fs.readFileSync(`test/json/Card/${file}`, 'utf8'))].flat()[0])
    .map((card) => [card.internalName, card]));

const commonCode = walk('server/game/cards').filter((file) => (/[\\/]common[\\/]/).test(file))
    .map((file) => ({ name: path.basename(file, '.ts'), source: fs.readFileSync(file, 'utf8') }));

const implemented = walk('server/game/cards').filter((file) => file.endsWith('.ts'))
    .map((file) => {
        const own = fs.readFileSync(file, 'utf8');
        const card = cardsByName.get(own.match(/internalName: '([^']+)'/)?.[1]);
        if (!card) {
            return null;
        }
        const source = own + commonCode.filter(({ name }) => own.includes(`extends ${name}`)).map((common) => common.source)
            .join('\n');
        const rawText = [card.text, card.deployBox, card.epicAction, card.pilotText].filter(Boolean).join(' // ')
            .replace(/<uq>/g, 'unique ')
            .replace(/<\/?[a-z]+>/g, '')
            .replace(/[’‘]/g, '\'')
            .replace(/\s+/g, ' ');
        return { card, file: file.replace(/\\/g, '/').replace('server/game/cards/', ''), source, code: plainCode(source), rawText, text: rawText.replace(/\([^)]*\)/g, '') };
    })
    .filter(Boolean)
    .sort((left, right) => left.file.localeCompare(right.file));

const [chosen] = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
for (const [name, check] of Object.entries(checks).filter(([key]) => !chosen || key === chosen)) {
    const found = implemented.map((entry) => ({ entry, mismatch: check(entry) || [] })).filter(({ mismatch }) => mismatch.length > 0);
    console.log(`${name}: ${found.length}`);
    if (chosen) {
        for (const { entry, mismatch } of found) {
            console.log(`\n## ${entry.card.internalName}  [${entry.file}]  -> ${mismatch.map((part) => part.trim()).join(' | ')}\n  "${entry.rawText}"`);
            if (process.argv.includes('--full')) {
                console.log(entry.code.slice(entry.code.search(/\n {4}(public|protected|private)[^\n]*setup/)).replace(/\n\s*\n/g, '\n')
                    .replace(/AbilityHelper\.immediateEffects|abilityHelper\.immediateEffects/g, 'IE')
                    .replace(/AbilityHelper|abilityHelper/g, 'AH')
                    .replace(/ {4}/g, ' '));
            }
        }
    }
}
