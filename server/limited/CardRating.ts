import { CardRole, CardThreat, KeepValue } from '../game/bots/cardSense/CardProfile';
import { cardProfile, THREAT_POINTS } from '../game/bots/cardSense/CardProfiles';
import type { ILimitedCard } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';
import { Rarity } from './SetRarities';

// How good a card is in a Sealed or Draft deck, whatever its aspects: what the bots pick and build by. It adds up the
// unit's stats for its cost, what the bots' reading of the card says of it (`cardSense`), and a little for its rarity.
// About 0 is a card a deck is content to play, 2 one it is glad of, and -1 or less one it would rather leave out.

const rarityPoints: Readonly<Record<Rarity, number>> = {
    [Rarity.Common]: 0,
    [Rarity.Uncommon]: 0.2,
    [Rarity.Special]: 0.2,
    [Rarity.Rare]: 0.5,
    [Rarity.Legendary]: 1,
};

const keepPoints: Readonly<Record<KeepValue, number>> = {
    [KeepValue.Resource]: -1.5,
    [KeepValue.Low]: -0.8,
    [KeepValue.Medium]: 0,
    [KeepValue.High]: 0.6,
    [KeepValue.Key]: 1.2,
};

/** The roles that decide games between decks with no plan of their own */
const rolePoints: Readonly<Partial<Record<CardRole, number>>> = {
    [CardRole.Removal]: 0.9,
    [CardRole.Finisher]: 0.4,
    [CardRole.Tokens]: 0.4,
    [CardRole.Draw]: 0.3,
    [CardRole.Defender]: 0.2,
};

/** A plain unit has about this much power and HP together for its cost */
const plainStats = (cost: number) => 2 + 1.9 * cost;

export function rateCard(card: ILimitedCard): number {
    const profile = cardProfile(card.internalName);
    let rating = rarityPoints[card.rarity] + keepPoints[profile.keep];
    for (const role of profile.roles) {
        rating += rolePoints[role] ?? 0;
    }

    switch (card.type) {
        case LimitedCardType.Unit:
            rating += 0.35 * ((card.power ?? 0) + (card.hp ?? 0) - plainStats(card.cost));
            rating += 0.25 * THREAT_POINTS[profile.threat ?? CardThreat.None];
            break;
        case LimitedCardType.Upgrade:
            // an upgrade is lost with its unit, so it has to give a lot
            rating += 0.25 * ((card.power ?? 0) + (card.hp ?? 0) - 1.5 * card.cost) - 0.6;
            break;
        case LimitedCardType.Event:
            // an event that removes nothing leaves the board as it was
            rating += profile.roles.includes(CardRole.Removal) ? 0 : -0.7;
            break;
        case LimitedCardType.Leader:
        case LimitedCardType.Base:
            break;
    }

    return card.implemented ? rating : rating - 5;
}
