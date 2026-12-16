import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import { KeepValue } from './CardProfile';
import type { IDeckPlan } from './DeckPlan';
import { DECK_PLANS } from './DeckPlanData';

/** The plan of the deck whose leaders these are, if there is one */
export function findDeckPlan(leaderInternalNames: readonly string[]): IDeckPlan | undefined {
    return DECK_PLANS.find((plan) => plan.leaders.every((leader) => leaderInternalNames.includes(leader.leader)));
}

/** The plan of the deck a player plays, if there is one, found by their leaders */
export function deckPlanOf(player: Player): IDeckPlan | undefined {
    return findDeckPlan(player.getAllDeckLeaders().map((leader) => leader.internalName));
}

/** How much a card is worth keeping in hand by its deck's plan: a card to keep is key, a card to resource first is a resource */
export function plannedKeepValue(plan: IDeckPlan, card: Card): KeepValue | undefined {
    if (plan.keep.includes(card.internalName)) {
        return KeepValue.Key;
    }
    if (plan.resourceFirst.includes(card.internalName)) {
        return KeepValue.Resource;
    }
    return undefined;
}

/** Whether a card counts as a play for the first turns by its deck's plan: a card to play early, or a cheap one not to resource first */
export function isPlannedEarlyPlay(plan: IDeckPlan, card: Card, effectiveCost: number): boolean {
    return plan.early.includes(card.internalName) || (effectiveCost <= 3 && !plan.resourceFirst.includes(card.internalName));
}
