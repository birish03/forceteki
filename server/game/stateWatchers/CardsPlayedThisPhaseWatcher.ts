import { StateWatcher } from '../core/stateWatcher/StateWatcher';
import type { Aspect, CardType, Trait, ZoneName } from '../core/Constants';
import { StateWatcherName } from '../core/Constants';
import type { StateWatcherRegistrar } from '../core/stateWatcher/StateWatcherRegistrar';
import type { Player } from '../core/Player';
import type { Card } from '../core/card/Card';
import type { IInPlayCard } from '../core/card/baseClasses/InPlayCard';
import type { IPlayableCard } from '../core/card/baseClasses/PlayableOrDeployableCard';
import type { Game } from '../core/Game';
import type { UnwrapRef } from '../core/GameObjectBase';

import { registerState, type GameObjectId } from '../core/GameObjectUtils';

export interface PlayedCardEntry {
    card: GameObjectId<IPlayableCard>;
    // playEvent: any;
    playEventId: number;
    originalZone?: ZoneName;
    inPlayId?: number;
    playedBy: GameObjectId<Player>;
    parentCard?: GameObjectId<IInPlayCard>;
    parentCardInPlayId?: number;

    /** Who controlled the parent card when the upgrade was played on it */
    parentCardController?: GameObjectId<Player>;
    hasWhenDefeatedAbilities?: boolean;
    playedAsType: CardType;

    /**
     * The card's traits and aspects as it was played. Read these rather than the card itself, which may have changed since: a
     * Clone that left play is no longer the unit it copied.
     */
    traits: Set<Trait>;
    aspects: Set<Aspect>;
}

@registerState()
export class CardsPlayedThisPhaseWatcher extends StateWatcher<PlayedCardEntry> {
    public constructor(
        game: Game,
        registrar: StateWatcherRegistrar) {
        super(game, StateWatcherName.CardsPlayedThisPhase, registrar);
    }

    protected override mapCurrentValue(stateValue: PlayedCardEntry[]): UnwrapRef<PlayedCardEntry[]> {
        return stateValue.map((x) => ({
            ...x,
            card: this.game.getFromId(x.card),
            playedBy: this.game.getFromId(x.playedBy),
            parentCard: this.game.getFromId(x.parentCard),
            parentCardController: this.game.getFromId(x.parentCardController)
        }));
    }

    /**
     * Returns an array of {@link PlayedCardEntry} objects representing every card played
     * in this phase so far and the player who played that card
     */
    public override getCurrentValue() {
        return super.getCurrentValue();
    }

    /** Filters the list of played cards in the state and returns the cards that match */
    public getCardsPlayed(filter: (entry: UnwrapRef<PlayedCardEntry>) => boolean): Card[] {
        return this.getCurrentValue()
            .filter(filter)
            .map((entry) => entry.card);
    }

    /** Check the list of played cards in the state if we found cards that match filters */
    public someCardPlayed(filter: (entry: UnwrapRef<PlayedCardEntry>) => boolean): boolean {
        return this.getCardsPlayed(filter).length > 0;
    }

    /**
     * "The first [card] you play each round / phase": whether `player` has yet to play a card matching the filter, so that the one
     * they are about to play is their first (cards are only played in the action phase, so a round and a phase are the same).
     *
     * Take the player from the card with the ability, not from the card about to be played: one played from another player's zone
     * is still controlled by its owner then.
     */
    public hasYetToPlay(player: Player, filter: (entry: UnwrapRef<PlayedCardEntry>) => boolean): boolean {
        return !this.someCardPlayed((entry) => entry.playedBy === player && filter(entry));
    }

    protected override setupWatcher() {
        // on card played, add the card to the player's list of cards played this phase
        this.addUpdater({
            when: {
                onCardPlayed: () => true,
            },
            update: (currentState: PlayedCardEntry[], event: any) =>
                currentState.concat({
                    card: event.card.getObjectId(),
                    playEventId: event.eventId,
                    originalZone: event.originalZone,
                    parentCard: event.card.isUpgrade() && event.card.isAttached() ? event.card.parentCard.getObjectId() : null,
                    parentCardInPlayId: event.card.isUpgrade() && event.card.parentCard?.canBeInPlay() ? event.card.parentCard.inPlayId : null,
                    parentCardController: event.card.isUpgrade() && event.card.isAttached() ? event.card.parentCard.controller.getObjectId() : null,
                    inPlayId: event.card.inPlayId ?? null,
                    playedBy: event.player.getObjectId(),
                    hasWhenDefeatedAbilities: event.card.canBeInPlay() && event.card.getTriggeredAbilities().some((ability) => ability.isWhenDefeated),
                    playedAsType: event.card.type,
                    traits: event.card.traits,
                    aspects: new Set<Aspect>(event.card.aspects),
                })
        });
    }

    protected override getResetValue(): PlayedCardEntry[] {
        return [];
    }
}
