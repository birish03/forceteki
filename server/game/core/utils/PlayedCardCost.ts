import type { Card } from '../card/Card';
import type { ICardStateGetter } from '../lki/CardStateGetter';
import { Contract } from './Contract';

/**
 * What a card that was played costs, or did cost when it left play: a Clone that has been defeated since still counts with
 * the cost of the unit it copied. The card that asks must set `usesLkiRegistry`.
 */
export function getPlayedCardCost(playedCard: Card, cardStates: ICardStateGetter): number {
    const played = cardStates.getLastKnownProperties(playedCard);
    Contract.assertTrue(played.hasCost(), `Expected ${playedCard.internalName} to have a cost`);

    return played.cost;
}
