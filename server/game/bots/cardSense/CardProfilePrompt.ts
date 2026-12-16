/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import type { ILlmMessage } from '../../../utils/llm/LlmClient';
import { LlmRole } from '../../../utils/llm/LlmClient';
import type { ICardProfileAnswer } from './CardProfile';
import { CardRole, CardThreat, KeepValue, KillPriority, PlayTiming } from './CardProfile';

// Track B, B6: what the model is told when it reads a card for its profile (CardProfile.ts). The same opening for every
// card, worked examples included, so that the model server reads it once and keeps it.

/** A card as the card data has it (test/json/Card), the parts the model reads */
export interface ICardText {
    internalName: string;
    title: string;
    subtitle?: string | null;
    types: readonly string[];
    cost?: number | null;
    power?: number | null;
    hp?: number | null;
    upgradePower?: number | null;
    upgradeHp?: number | null;
    arena?: string | null;
    aspects?: readonly string[] | null;
    traits?: readonly string[] | null;
    keywords?: readonly string[] | null;
    text?: string | null;
    deployBox?: string | null;
    epicAction?: string | null;

    /** A Pilot's text as an upgrade on a Vehicle: Piloting and what the attached unit gains */
    pilotText?: string | null;
}

/** Whether a card has anything to read beyond its stats: a card without would get the same profile every time */
export function hasCardText(card: ICardText): boolean {
    return [card.text, card.deployBox, card.epicAction, card.pilotText].some((part) => (part ?? '').trim().length > 0);
}

/** A paragraph of text that happens once, when the card is played or defeated, rather than while it is in play */
const ONE_OFF = /^((When Played|When Defeated)(\/(When Played|When Defeated))*:|(Ambush|Shielded|Smuggle|Exploit|Support|Hidden|Bounty|Plot)\b)/i;

/** A keyword the bots count already ({@link unitValue}), alone in its paragraph */
const COUNTED_KEYWORD = /^(Sentinel|Overwhelm|Saboteur|Grit|Raid \d+|Restore \d+)\b/i;

/** A paragraph that starts an ability of its own, rather than going on with the one before (the options of "Choose one:") */
const STARTS_ABILITY = /^(On Attack|When|While|Action|Each|Other|Enemy|Friendly|This|Coordinate|Epic Action|Piloting|Pilot)\b/i;

/**
 * The parts of a unit's text that last while it is in play: all of it but what happens When Played or When Defeated, the
 * keywords the bots count already, and reminder text. Empty for a unit whose text is only those, whatever it does.
 */
export function lastingText(card: ICardText): string {
    const lasting: string[] = [];
    let goingOnWithOneOff = false;
    for (const paragraph of (card.text ?? '').split(/\n+/).map((part) => part.trim())
        .filter(Boolean)) {
        if (ONE_OFF.test(paragraph)) {
            goingOnWithOneOff = paragraph.endsWith(':');
            continue;
        }
        if (goingOnWithOneOff && !STARTS_ABILITY.test(paragraph)) {
            continue;
        }
        goingOnWithOneOff = false;
        if (!COUNTED_KEYWORD.test(paragraph) && !(/^\(.*\)$/).test(paragraph)) {
            lasting.push(paragraph);
        }
    }
    return lasting.join(' ');
}

/** Whether a unit's profile can only say "no threat": none of its text lasts while it is in play (see {@link lastingText}) */
export function hasNoLastingText(card: ICardText): boolean {
    return card.types.includes('unit') && !card.types.includes('leader') && lastingText(card).length === 0;
}

/** The card in a few lines, as the model reads it */
export function describeCardText(card: ICardText): string {
    const name = card.subtitle ? `${card.title}, ${card.subtitle}` : card.title;
    const lines = [`${name} (${card.types.join(' ')})`];
    const facts: string[] = [];
    if (card.cost != null) {
        facts.push(`cost ${card.cost}`);
    }
    if (card.power != null && card.hp != null) {
        facts.push(`${card.power} power, ${card.hp} HP`);
    }
    if (card.upgradePower != null || card.upgradeHp != null) {
        facts.push(`gives ${card.upgradePower ?? 0}/${card.upgradeHp ?? 0}`);
    }
    if (card.arena) {
        facts.push(`${card.arena} arena`);
    }
    if (card.aspects?.length) {
        facts.push(`aspects ${card.aspects.join(', ')}`);
    }
    if (card.traits?.length) {
        facts.push(`traits ${card.traits.join(', ')}`);
    }
    lines.push(facts.join('; '));
    const isLeader = card.types.includes('leader');
    if (card.text?.trim()) {
        lines.push(`${isLeader ? 'Leader side' : 'Text'}: ${card.text.trim().replace(/\s*\n+\s*/g, ' ')}`);
    }
    if (card.pilotText?.trim()) {
        lines.push(`As a Pilot: ${card.pilotText.trim().replace(/\s*\n+\s*/g, ' ')}`);
    }
    if (card.epicAction?.trim()) {
        lines.push(card.epicAction.trim());
    }
    if (card.deployBox?.trim()) {
        lines.push(`Unit side, once deployed: ${card.deployBox.trim().replace(/\s*\n+\s*/g, ' ')}`);
    }
    if (card.types.includes('unit') && !isLeader) {
        lines.push(`Lasting while in play (rate threat on this only): ${lastingText(card) || 'nothing'}`);
    }
    return lines.join('\n');
}

const instructions = `You rate the cards of Star Wars: Unlimited for a bot that plays Twin Suns: four players, each for
themselves, each with two leaders and an 80-card deck of single copies. The player whose base has the most HP left at the end
wins. "An opponent" is any one other player; "each opponent" is all three.

The bot already counts a unit's power and HP, and the keywords Sentinel, Overwhelm, Saboteur, Grit, Raid and Restore.
It also sees one-off effects happen when it tries a move: what a card does When Played, or When Defeated, or as an event.
Your rating tells it what it can't see: what a card keeps doing while it stays in play, and what a card is worth in hand.

Answer in JSON:
- reading: one or two sentences on what the card does in practice at a table of four.
- threat: what its abilities are worth while it is in play, beyond its power, HP and the keywords above. Count abilities that
  keep paying (On Attack, a trigger that can happen every round, an Action ability, an effect on other cards, a keyword not
  listed above). Don't count When Played or When Defeated: a unit whose text is only those and the keywords above has threat
  none, however strong it is. Events: always none. Upgrades: what the ability gives the unit
  it is on, beyond its +power/+HP. Leaders: what their abilities are worth each round, on the leader side and the unit side.
  Pilots (As a Pilot): rate threat on the unit's own text, and count what it gives a Vehicle as a Pilot in keep and why.
  - none: nothing beyond its stats.
  - minor: a small edge now and then.
  - moderate: a clear edge every round or nearly.
  - major: a lot every round: a card, damage to every opponent, a unit made stronger, protection for the whole board.
  - severe: wins the game if left alone.
- kill: for a unit, how much the other players want it gone. avoid: only when its When Defeated pays its controller more than
  the unit is worth, or badly hurts whoever defeats it (K-2SO). A small When Defeated (a card, a token, a little healing or
  damage) is normal, and a big unit is worth defeating whatever it does when defeated. A Bounty goes to whoever defeats it:
  high. normal. high: worth spending an attack or removal on, beyond its stats. urgent: remove it as soon as you can.
  Not a unit: normal.
- keep: how much its owner loses by putting it into resources instead of keeping it to play. resource: weak or rarely useful,
  or a Plot or Smuggle card, which can be played from the resources.
  low. medium. high. key: the best answer the deck has, or a card the deck is built around. Leaders: key.
- timing: early (cheap, better the sooner it is in play), any, on-target (wait for a target worth it), reactive (hold it for
  the right moment or a combination), late (big, or best once the board is full).
- roles: any of ${Object.values(CardRole).join(', ')}.
- why: one line, at most 25 words, on what matters most: why to kill it or leave it, keep it or resource it.`;

/** The worked examples: each a card and its answer */
const examples: readonly (readonly [ICardText, ICardProfileAnswer])[] = [
    [
        {
            internalName: 'rancor-keeper', title: 'Rancor Keeper', types: ['unit'], cost: 2, power: 2, hp: 4, arena: 'ground',
            aspects: ['vigilance', 'aggression'], traits: ['underworld'],
            text: 'When a friendly unit is dealt damage and survives: Deal 1 damage to any number of bases. Use this ability only once each round.',
        },
        {
            reading: 'Almost every round one of its controller\'s units is hit and survives, so it deals 1 damage to each of the other three bases: 3 a round, for 2 resources.',
            threat: CardThreat.Major, kill: KillPriority.Urgent, keep: KeepValue.High, timing: PlayTiming.Early,
            roles: [CardRole.BaseDamage, CardRole.Engine],
            why: 'Pings every opponent\'s base each round it lives. Kill it early; its 4 HP needs a real attack.',
        },
    ],
    [
        {
            internalName: 'k2so#cassians-counterpart', title: 'K-2SO', subtitle: 'Cassian\'s Counterpart', types: ['unit'], cost: 4, power: 4,
            hp: 4, arena: 'ground', aspects: ['aggression', 'heroism'], traits: ['rebel', 'droid'], keywords: ['overwhelm'],
            text: 'Overwhelm\n\nWhen Defeated: For each opponent, choose one: either deal 3 damage to that player\'s base, or that player discards a card from their hand.',
        },
        {
            reading: 'A solid attacker. Whenever it is defeated, every one of its controller\'s opponents takes 3 base damage or discards a card.',
            threat: CardThreat.None, kill: KillPriority.Avoid, keep: KeepValue.High, timing: PlayTiming.Any,
            roles: [CardRole.Attacker, CardRole.BaseDamage],
            why: 'Whoever defeats it, all three opponents pay. Leave it alive, or let someone else kill it.',
        },
    ],
    [
        {
            internalName: 'patrolling-vwing', title: 'Patrolling V-Wing', types: ['unit'], cost: 2, power: 1, hp: 1, arena: 'space',
            aspects: [], traits: ['vehicle', 'fighter'], text: 'When Played: Draw a card.',
        },
        {
            reading: 'Replaces itself with a card when played, then is a small 1/1 fighter.',
            threat: CardThreat.None, kill: KillPriority.Normal, keep: KeepValue.Low, timing: PlayTiming.Early,
            roles: [CardRole.Draw],
            why: 'Cheap and draws a card, but a weak body: a fine resource when the hand is full of better cards.',
        },
    ],
    [
        {
            internalName: 'rukh#thrawns-assassin', title: 'Rukh', subtitle: 'Thrawn\'s Assassin', types: ['unit'], cost: 5, power: 3, hp: 6,
            arena: 'ground', aspects: ['cunning', 'villainy'], traits: ['imperial'], keywords: ['shielded'],
            text: 'Shielded\n\nWhen this unit deals combat damage to a non-leader unit while attacking: Defeat that unit.',
        },
        {
            reading: 'Each attack on a unit defeats it, however big, and the Shield lets it survive the first hit back.',
            threat: CardThreat.Major, kill: KillPriority.High, keep: KeepValue.High, timing: PlayTiming.Any,
            roles: [CardRole.Removal, CardRole.Attacker],
            why: 'Kills any non-leader unit it attacks, every round. Remove it before it eats the board.',
        },
    ],
    [
        {
            internalName: 'shoot-down', title: 'Shoot Down', types: ['event'], cost: 2, aspects: ['aggression'], traits: ['tactic'],
            text: 'Deal 3 damage to a space unit. If that unit is defeated this way, you may deal 2 damage to a base.',
        },
        {
            reading: 'Cheap removal for a small space unit, with 2 base damage if it kills.',
            threat: CardThreat.None, kill: KillPriority.Normal, keep: KeepValue.Medium, timing: PlayTiming.OnTarget,
            roles: [CardRole.Removal, CardRole.BaseDamage],
            why: 'Hold it for a space unit worth 3 damage; useless with no space units out.',
        },
    ],
    [
        {
            internalName: 'superlaser-blast', title: 'Superlaser Blast', types: ['event'], cost: 8, aspects: ['command', 'villainy'],
            traits: ['disaster'], text: 'Defeat all units.',
        },
        {
            reading: 'Wipes every unit off the table, everyone\'s alike.',
            threat: CardThreat.None, kill: KillPriority.Normal, keep: KeepValue.Key, timing: PlayTiming.Late,
            roles: [CardRole.Removal, CardRole.Finisher],
            why: 'Save it for when the others have far more on the board than its owner.',
        },
    ],
    [
        {
            internalName: 'grand-moff-tarkin#oversector-governor', title: 'Grand Moff Tarkin', subtitle: 'Oversector Governor', types: ['leader'],
            cost: 5, power: 2, hp: 7, arena: 'ground', aspects: ['villainy', 'command'], traits: ['imperial', 'official'],
            text: 'Action [1 resource, exhaust]: Give an Experience token to an Imperial unit.',
            epicAction: 'Epic Action: If you control 5 or more resources, deploy this leader.',
            deployBox: 'On Attack: You may give an Experience token to another Imperial unit.',
        },
        {
            reading: 'Each round, a permanent +1/+1 for an Imperial unit; deployed, it gives one each time it attacks.',
            threat: CardThreat.Moderate, kill: KillPriority.High, keep: KeepValue.Key, timing: PlayTiming.Any,
            roles: [CardRole.Support, CardRole.Engine],
            why: 'Grows an Imperial board a little every round.',
        },
    ],
    [
        {
            internalName: 'jedi-lightsaber', title: 'Jedi Lightsaber', types: ['upgrade'], cost: 3, upgradePower: 3, upgradeHp: 3,
            aspects: ['heroism', 'vigilance'], traits: ['item', 'weapon', 'lightsaber'],
            text: 'Attach to a non-VEHICLE unit.\n\nIf attached unit is a FORCE unit, it gains: "On Attack: Give the defender -2/-2 for this phase."',
        },
        {
            reading: '+3/+3 on a unit; on a Force unit each attack also shrinks the defender by 2/2.',
            threat: CardThreat.Moderate, kill: KillPriority.Normal, keep: KeepValue.Medium, timing: PlayTiming.OnTarget,
            roles: [CardRole.Attacker],
            why: 'Best on a Force unit, where it wins most fights; plain +3/+3 elsewhere.',
        },
    ],
];

/** The opening every card's question starts with: the instructions and the worked examples */
function openingMessages(): ILlmMessage[] {
    return [
        { role: LlmRole.System, content: instructions },
        ...examples.flatMap(([card, answer]) => [
            { role: LlmRole.User, content: describeCardText(card) },
            { role: LlmRole.Assistant, content: JSON.stringify(answer) },
        ]),
    ];
}

/** What the model is asked for one card's profile */
export function cardProfileMessages(card: ICardText): ILlmMessage[] {
    return [...openingMessages(), { role: LlmRole.User, content: describeCardText(card) }];
}

/** The internal names of the cards in the worked examples, which keep their answers there */
export const exampleCardNames: readonly string[] = examples.map(([card]) => card.internalName);

/** The worked examples' answers, as their profiles */
export const exampleCardAnswers: ReadonlyMap<string, ICardProfileAnswer> = new Map(examples.map(([card, answer]) => [card.internalName, answer]));
