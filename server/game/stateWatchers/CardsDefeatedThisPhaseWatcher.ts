import { StateWatcher } from '../core/stateWatcher/StateWatcher';
import { StateWatcherName } from '../core/Constants';
import type { StateWatcherRegistrar } from '../core/stateWatcher/StateWatcherRegistrar';
import type { Player } from '../core/Player';
import type { IInPlayCard } from '../core/card/baseClasses/InPlayCard';
import type { IUnitCard } from '../core/card/propertyMixins/UnitProperties';
import { EnumHelpers } from '../core/utils/EnumHelpers';
import type { Game } from '../core/Game';
import type { UnwrapRef, UnwrapRefObject } from '../core/GameObjectBase';
import type { IDefeatSource } from '../IDamageOrDefeatSource';
import { registerState, type GameObjectId } from '../core/GameObjectUtils';
import type { IStateWatcherLKIEntry } from '../core/stateWatcher/StateWatcher';

export interface DefeatedCardEntry {
    card: GameObjectId<IInPlayCard>;
    inPlayId: number;
    controlledBy: GameObjectId<Player>;
    defeatedBy?: GameObjectId<Player>;
    wasDefeatedWhileAttacking: IDefeatSource;
    lastKnownInformation: IStateWatcherLKIEntry;
}

interface InPlayUnit {
    unit: IUnitCard;
    inPlayId: number;
}

/**
 * Tracks both units and upgrades defeated this phase. The helpers about units leave the upgrades out, and the other way
 * round; {@link getCurrentValue} returns both, so cards should use a helper.
 */
@registerState()
export class CardsDefeatedThisPhaseWatcher extends StateWatcher<DefeatedCardEntry> {
    public constructor(
        game: Game,
        registrar: StateWatcherRegistrar) {
        super(game, StateWatcherName.CardsDefeatedThisPhase, registrar);
    }

    protected override mapCurrentValue(stateValue: DefeatedCardEntry[]): UnwrapRefObject<DefeatedCardEntry>[] {
        return stateValue.map((x) => ({
            inPlayId: x.inPlayId,
            card: this.game.getFromId(x.card),
            controlledBy: this.game.getFromId(x.controlledBy),
            defeatedBy: this.game.getFromId(x.defeatedBy),
            wasDefeatedWhileAttacking: x.wasDefeatedWhileAttacking,
            lastKnownInformation: {
                traits: x.lastKnownInformation.traits,
                aspects: x.lastKnownInformation.aspects,
                type: x.lastKnownInformation.type,
                power: x.lastKnownInformation.power,
                arena: x.lastKnownInformation.arena,
            }
        }));
    }

    /** Check if some unit matching the filter was defeated this phase */
    public someUnitDefeatedThisPhase(filter: (entry: UnwrapRef<DefeatedCardEntry>) => boolean): boolean {
        return this.getDefeatedUnits(filter).length > 0;
    }

    /** Get the list of all units that were defeated this phase, whoever controlled them (upgrades are left out) */
    public getDefeatedUnits(filter: (entry: UnwrapRef<DefeatedCardEntry>) => boolean = () => true): InPlayUnit[] {
        return this.getCurrentValue()
            .filter((entry) => EnumHelpers.isUnit(entry.lastKnownInformation.type))
            .filter(filter)
            .map((entry) => ({ unit: entry.card as IUnitCard, inPlayId: entry.inPlayId }));
    }

    /** Get the list of the specified player's units that were defeated */
    public getDefeatedUnitsControlledByPlayer(controller: Player): InPlayUnit[] {
        return this.getDefeatedUnits((entry) => entry.controlledBy === controller);
    }

    /**
     * Check if a specific copy of a unit was defeated this phase, as a unit: a Pilot that was an upgrade when it was defeated
     * doesn't count (official ruling 2025-02-18, for The Emperor's Legion and Spark of Hope)
     */
    public wasDefeatedThisPhase(card: IUnitCard, inPlayId?: number): boolean {
        const inPlayIdToCheck = inPlayId ?? (card.isInPlay() ? card.inPlayId : card.mostRecentInPlayId);

        return this.someUnitDefeatedThisPhase((entry) => entry.card === card && entry.inPlayId === inPlayIdToCheck);
    }

    /** Check if there is some units controlled by player that was defeated this phase */
    public someDefeatedUnitControlledByPlayer(controller: Player): boolean {
        return this.getDefeatedUnitsControlledByPlayer(controller).length > 0;
    }

    /** Check if there is some units controlled by player that was defeated this phase */
    public someDefeatedWhileAttackingUnitControlledByPlayer(controller: Player): boolean {
        return this.getCurrentValue()
            .filter((entry) =>
                EnumHelpers.isUnit(entry.lastKnownInformation.type) &&
                entry.controlledBy === controller &&
                entry.wasDefeatedWhileAttacking
            ).length > 0;
    }

    /** Check if the given player defeated an enemy unit */
    public playerDefeatedEnemyUnit(player: Player): boolean {
        return this.someUnitDefeatedThisPhase((entry) => player.isOpponentOf(entry.controlledBy) && entry.defeatedBy === player);
    }

    /**
     * "If a friendly unit was defeated this phase": a unit the player controlled or, in 2v2 Twin Suns, one a teammate
     * controlled (RULES.md T4)
     */
    public someDefeatedFriendlyUnit(player: Player): boolean {
        return player.team.some((teamPlayer) => this.someDefeatedUnitControlledByPlayer(teamPlayer));
    }

    /** The friendly units defeated this phase: see {@link someDefeatedFriendlyUnit} */
    public getDefeatedFriendlyUnits(player: Player): InPlayUnit[] {
        return player.team.flatMap((teamPlayer) => this.getDefeatedUnitsControlledByPlayer(teamPlayer));
    }

    /** "If an enemy unit was defeated this phase": counts for the rest of the phase, even if its controller has been eliminated since */
    public someDefeatedEnemyUnit(player: Player): boolean {
        return this.getDefeatedEnemyUnits(player).length > 0;
    }

    /** The enemy units defeated this phase: see {@link someDefeatedEnemyUnit} */
    public getDefeatedEnemyUnits(player: Player): InPlayUnit[] {
        return this.getDefeatedUnits((entry) => player.isOpponentOf(entry.controlledBy));
    }

    /** "If a friendly unit was defeated while attacking this phase": see {@link someDefeatedFriendlyUnit} */
    public someDefeatedWhileAttackingFriendlyUnit(player: Player): boolean {
        return player.team.some((teamPlayer) => this.someDefeatedWhileAttackingUnitControlledByPlayer(teamPlayer));
    }

    /** "If a friendly upgrade was defeated this phase": see {@link someDefeatedFriendlyUnit} */
    public someFriendlyUpgradeDefeatedThisPhase(player: Player): boolean {
        return player.team.some((teamPlayer) => this.someUpgradeDefeatedThisPhase({ controller: teamPlayer }));
    }

    /** Check if some upgrade matching the given criteria was defeated this phase */
    public someUpgradeDefeatedThisPhase({ controller, filter }: {
        controller?: Player;
        filter?: (entry: UnwrapRef<DefeatedCardEntry>) => boolean;
    } = {}): boolean {
        return this.getCurrentValue()
            .filter((entry) => EnumHelpers.isUpgrade(entry.lastKnownInformation.type))
            .filter((entry) => controller == null || entry.controlledBy === controller)
            .filter((entry) => filter == null || filter(entry))
            .length > 0;
    }

    protected override setupWatcher() {
        this.addUpdater({
            when: {
                onCardDefeated: (event) =>
                    EnumHelpers.isUnit(event.lastKnownInformation.type) ||
                    EnumHelpers.isUpgrade(event.lastKnownInformation.type)
            },
            update: (currentState: DefeatedCardEntry[], event: any) =>
                currentState.concat({
                    card: event.card.getObjectId(),
                    inPlayId: event.lastKnownInformation.inPlayId,
                    controlledBy: event.lastKnownInformation.controller.getObjectId(),
                    defeatedBy: event.defeatSource.player?.getObjectId(),
                    wasDefeatedWhileAttacking: event.isDefeatedWhileAttacking,
                    lastKnownInformation: {
                        traits: event.lastKnownInformation.traits,
                        aspects: event.lastKnownInformation.aspects,
                        type: event.lastKnownInformation.type,
                        power: event.lastKnownInformation.power,
                        arena: event.lastKnownInformation.arena,
                    }
                })
        });
    }

    protected override getResetValue(): DefeatedCardEntry[] {
        return [];
    }
}
