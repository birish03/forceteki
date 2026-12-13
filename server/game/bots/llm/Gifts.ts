/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import { GiftKind } from '../Deeds';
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

/** What a card could give someone other than its controller */
function giftsOf(card: Card, isInHand: boolean): GiftKind[] {
    const abilities = rulesText(card).split(' / ')
        // a reminder of what a keyword does names who does it: "(When this unit attacks, heal 2 damage from your base.)"
        .map((ability) => ability.replace(/\([^)]*\)/g, '').trim())
        .filter((ability) => !beyondControl.test(ability) && (isInHand || !onArrival.test(ability)));
    return Object.values(GiftKind).filter((gift) => giftWords[gift].some((pattern) => abilities.some((ability) => pattern.test(ability))));
}

/** The cards that could give each kind of gift */
export type GiftsInReach = ReadonlyMap<GiftKind, readonly Card[]>;

/**
 * What a player could give another with what they have on the table: units, their upgrades, leaders, and a base whose epic
 * action is left. With `withHand`, what is in their hand too: only for the bot's own.
 */
export function giftsInReach(player: Player, { withHand = false } = {}): GiftsInReach {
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
        for (const gift of giftsOf(card, isInHand)) {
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
    const own = giftsInReach(me, { withHand: true });
    return [
        ...others.map((other) => {
            const gifts = giftsInReach(other);
            return `${handleOf.get(other)} ${other.name} ${gifts.size > 0 ? `could give: ${inWords(gifts)}` : 'has no card on the table that gives anyone anything'}.`;
        }),
        own.size > 0 ? `You could give: ${inWords(own)}.` : 'You have nothing to give.',
    ];
}

/** What a chat line calls each gift. "Card" and "droid" are said of everything, so those take a verb. */
const giftNames: Readonly<Record<GiftKind, RegExp>> = {
    [GiftKind.Unit]: /\b(?:gives?|giving|creates?|makes?|gets?)\b[^.?!]*\b(?:token|droid|trooper)s?\b/i,
    [GiftKind.Credit]: /\bcredits?\b/i,
    [GiftKind.Shield]: /\bshield(?:s|ing)?\b/i,
    [GiftKind.Experience]: /\b(?:experience|xp|advantage token)s?\b/i,
    [GiftKind.Heal]: /\b(?:heal(?:s|ing)?|repairs?)\b/i,
    [GiftKind.Card]: /\bdraw(?:s|ing)?\b|\b(?:gives?|giving)\b[^.?!]*\bcards?\b/i,
};

/** The gifts a line speaks of */
export function giftsNamedIn(text: string): GiftKind[] {
    return Object.values(GiftKind).filter((gift) => giftNames[gift].test(text));
}

/** "How should I give you a card?", "I don't have a heal" */
const isNoOffer = /\b(?:how|what|which|where|can['’]?t|cannot|don['’]?t|no|not|none|nothing)\b/i;

/** The gifts someone speaks of as theirs to give */
export function giftsOfferedIn(text: string): GiftKind[] {
    const sentences = text.split(/(?<=[.!?])\s+/);
    return [...new Set(sentences.filter((sentence) => !isNoOffer.test(sentence)).flatMap(giftsNamedIn))];
}
