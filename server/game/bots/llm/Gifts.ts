/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import { PhaseName } from '../../core/Constants';
import { GiftKind } from '../Deeds';
import { promisesSomething } from './ChatLines';
import type { ITableDescription } from './TableDescriber';
import { rulesText } from './TableDescriber';

// Track L, L4: what a player could really give another, read from the cards' own text. A model asks for a card draw, or
// offers one, without looking whether anyone has a card for it: what can be given is the engine's to say.

/** Whoever the gift goes to does it: "they draw 2 cards", "an opponent heals 1 damage", "they each heal 1 and create a token" */
const byAnother = (verb: string) => new RegExp(`\\b(?:they|opponents?|players?|controller)(?: each)?(?: may)? (?:[^.]*\\band )?(?:each )?${verb}\\b`, 'i');

/** "a unit", "another non-Vehicle unit", "each of up to 2 units", "an enemy unit": not "a friendly unit", which is the giver's */
const anyOf = (noun: string) => `(?:an?|another|that|each of(?: up to)? (?:\\d|any number of)|each other|up to \\d|\\d)(?: (?:other|enemy|non-\\w+|ground|space))* ${noun}`;

const tokenTo = (token: string) => [
    new RegExp(`\\bgives? (?:an?|\\d) ${token} tokens? to ${anyOf('units?')}\\b`, 'i'),
    // "Choose a unit. ... give an Experience token to it"
    new RegExp(`\\b(?:choose|from) an? (?:enemy )?unit\\b.*\\bgives? (?:an?|\\d) ${token} tokens? to it\\b`, 'i'),
];

/** The words of an ability that can do another player a good turn, by what it gives */
const giftWords: Readonly<Record<GiftKind, readonly RegExp[]>> = {
    [GiftKind.Unit]: [byAnother('creates? (?!(?:(?:an?|\\d) )?Credit)')],
    [GiftKind.Credit]: [byAnother('creates? (?:(?:an?|\\d) )?Credit')],
    [GiftKind.Shield]: tokenTo('Shield'),
    [GiftKind.Experience]: tokenTo('(?:Experience|Advantage)'),
    [GiftKind.Heal]: [
        byAnother('heals?'),
        new RegExp(`\\bheals?\\b[^.]*\\bfrom ${anyOf('(?:units?|bases?)')}\\b`, 'i'),
        /\bchoose an? (?:unit|base)\b.*\bheals?\b[^.]*\bfrom it\b/i,
    ],
    [GiftKind.Card]: [byAnother('draws?')],
};

/** An ability that goes off when the card is defeated, or a bounty, for whoever defeats a unit: nobody can promise it */
const beyondControl = /^When Defeated\b|\bBounty\b/i;

/** An ability a card in play has used already */
const onArrival = /^When Played(?!\/On Attack)/i;

/** An ability that takes a ready card, and exhausts it */
const needsReady = /^Action \[[^\]]*\bExhaust\b|^(?:When Played\/)?On Attack\b/i;

/** The gifts an ability's words, or a prompt's, have for whoever is chosen */
export function giftsInEffect(text: string): GiftKind[] {
    return Object.values(GiftKind).filter((gift) => giftWords[gift].some((pattern) => pattern.test(text)));
}

/** What a card could give someone other than its controller: with `asItStands`, before it is readied again */
function giftsOf(card: Card, isInHand: boolean, asItStands: boolean): GiftKind[] {
    const isExhausted = asItStands && !isInHand && (card.isUnit() || card.isLeader()) && card.exhausted;
    const abilities = rulesText(card).split(' / ')
        // a reminder of what a keyword does names who does it: "(When this unit attacks, heal 2 damage from your base.)"
        .map((ability) => ability.replace(/\([^)]*\)/g, '').trim())
        .filter((ability) => !beyondControl.test(ability) && (isInHand || !onArrival.test(ability)) && !(isExhausted && needsReady.test(ability)));
    return Object.values(GiftKind).filter((gift) => abilities.some((ability) => giftsInEffect(ability).includes(gift)));
}

/** The cards that could give each kind of gift */
export type GiftsInReach = ReadonlyMap<GiftKind, readonly Card[]>;

/**
 * What a player could give another with what they have on the table: units, their upgrades, leaders, and a base whose epic
 * action is left. With `withHand`, what is in their hand too: only for the bot's own. With `thisPhase`, only what they still
 * can before the action phase is over, if there is one: nothing once they have passed, nor what an exhausted card does.
 */
export function giftsInReach(player: Player, { withHand = false, thisPhase = false } = {}): GiftsInReach {
    const asItStands = thisPhase && player.game.currentPhase === PhaseName.Action;
    if (asItStands && player.passedActionPhase) {
        return new Map();
    }
    const units: Card[] = player.getArenaUnits();
    const leaders = player.getAllDeckLeaders().filter((leader) => !units.includes(leader));
    const onTable = [
        ...units,
        ...player.getArenaUnits().flatMap((unit) => unit.upgrades),
        ...leaders,
        ...(player.base.printedText.epicAction && player.base.epicActionSpent ? [] : [player.base]),
    ];
    const gifts = new Map<GiftKind, Card[]>();
    const add = (card: Card, isInHand: boolean) => {
        for (const gift of giftsOf(card, isInHand, asItStands)) {
            gifts.set(gift, [...gifts.get(gift) ?? [], card]);
        }
    };
    onTable.forEach((card) => add(card, false));
    if (withHand) {
        player.hand.forEach((card) => add(card, true));
    }
    return gifts;
}

/** What each of the `others`, and the bot itself, could give, for the model: nothing when there is nobody to make a deal with */
export function describeGifts(me: Player, others: readonly Player[], { handles }: ITableDescription): string[] {
    if (others.length === 0) {
        return [];
    }
    const handleOf = new Map<Card | Player, string>([...handles.cards, ...handles.players].map(([handle, named]) => [named, handle]));
    const inWords = (gifts: GiftsInReach) => [...gifts]
        .map(([gift, cards]) => `${gift} (${cards.map((card) => `${handleOf.has(card) ? `${handleOf.get(card)} ` : ''}${card.title}`).join(' or ')})`)
        .join(', ');
    // an exhausted leader's gift is none to promise for this round
    const line = (giver: Player, could: string, none: string, withHand = false) => {
        const gifts = giftsInReach(giver, { withHand, thisPhase: true });
        const later = new Map([...giftsInReach(giver, { withHand })].filter(([gift]) => !gifts.has(gift)));
        return [
            ...(gifts.size > 0 || later.size === 0 ? [`${gifts.size > 0 ? `${could} give: ${inWords(gifts)}` : none}.`] : []),
            ...(later.size > 0 ? [`${could} give, but not before next round: ${inWords(later)}.`] : []),
        ].join(' ');
    };
    return [
        ...others.map((other) => {
            const name = `${handleOf.get(other)} ${other.name}`;
            return line(other, `${name} could`, `${name} has no card on the table that gives anyone anything`);
        }),
        line(me, 'You could', 'You have nothing to give', true),
    ];
}

/** What a chat line calls each gift. "Card" and "droid" are said of everything, so those take a verb. */
const giftNames: Readonly<Record<GiftKind, RegExp>> = {
    [GiftKind.Unit]: /\b(?:gives?|giving|creates?|makes?|gets?)\b[^.?!]*\b(?:token|droid|trooper)s?\b/i,
    [GiftKind.Credit]: /\bcredits?\b/i,
    [GiftKind.Shield]: /\bshield(?:s|ing)?\b/i,
    [GiftKind.Experience]: /\b(?:experience|xp|advantage token)s?\b/i,
    [GiftKind.Heal]: /\b(?:heal(?:s|ing)?|repairs?|restor(?:es?|ing|ation)(?! counter))\b/i,
    [GiftKind.Card]: /\bdraw(?:s|ing)?\b|\b(?:gives?|giving)\b[^.?!]*\bcards?\b/i,
};

/** The gifts a line speaks of */
export function giftsNamedIn(text: string): GiftKind[] {
    return Object.values(GiftKind).filter((gift) => giftNames[gift].test(text));
}

/** "How should I give you a card?", "I don't have a heal" */
const isNoOffer = /\b(?:how|what|which|where|can['’]?t|cannot|don['’]?t|no|not|none|nothing)\b/i;

/** "I require a heal from your base", "give me a Shield", "Provide a card draw." */
const isRequest = /^(?:please )?(?:provide|deliver|supply)\b|\bI(?:['’]d| would| will)? (?:require|want|need|demand|expect|like)\b|\b(?:give|pay|hand|send|grant|get|heal|shield|repair) (?:me|my)\b|\blet me draw\b/i;

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/);

/** "I'll shield you if you don't attack me": a "don't" is about its own part of a sentence */
const clausesOf = (text: string) => text.split(/(?<=[.!?,;:])\s+|\s+(?=(?:if|unless|but|as long as|provided that|because|while|so that)\b)/i);

/** The gifts someone speaks of as theirs to give */
export function giftsOfferedIn(text: string): GiftKind[] {
    return [...new Set(clausesOf(text).filter((clause) => !isNoOffer.test(clause))
        .flatMap(giftsNamedIn))];
}

/** The gifts someone says they will give, or puts on offer: "I'll shield you", not "if you shield me" */
export function giftsPromisedIn(text: string): GiftKind[] {
    return giftsOfferedIn(clausesOf(text).filter(promisesSomething)
        .join(' '));
}

/** The gifts someone asks for */
export function giftsAskedForIn(text: string): GiftKind[] {
    return [...new Set(sentencesOf(text).filter((sentence) => isRequest.test(sentence))
        .flatMap(giftsNamedIn))];
}
