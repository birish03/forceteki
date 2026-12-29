import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { IAbilityHelper } from '../../../AbilityHelper';
import { PhaseName, TargetMode, WildcardCardType, WildcardRelativePlayer, WildcardZoneName } from '../../../core/Constants';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { Card } from '../../../core/card/Card';
import type { GameSystem } from '../../../core/gameSystem/GameSystem';
import type { Player } from '../../../core/Player';
import { Helpers } from '../../../core/utils/Helpers';

export default class ImproprietyAmongThieves extends EventCard {
    protected override getImplementationId() {
        return {
            id: '1302133998',
            internalName: 'impropriety-among-thieves'
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Choose a ready non-leader unit controlled by each player.',
            targetResolvers: {
                ownUnit: {
                    activePromptTitle: 'Choose a friendly ready non-leader unit',
                    controller: (context) => context.player,
                    cardTypeFilter: WildcardCardType.NonLeaderUnit,
                    zoneFilter: WildcardZoneName.AnyArena,
                    cardCondition: (card) => this.isReadyNonLeaderUnit(card)
                },
                // one ready non-leader unit of each other player (one unit in a 1v1 game), only if every one of them has one
                otherUnits: {
                    dependsOn: 'ownUnit',
                    mode: TargetMode.ExactlyVariable,
                    numCardsFunc: (context) => this.otherPlayers(context).length,
                    activePromptTitle: (context) => (this.otherPlayers(context).length > 1
                        ? 'Choose a ready non-leader unit controlled by each other player'
                        : 'Choose an enemy ready non-leader unit'),
                    controller: WildcardRelativePlayer.Any,
                    cardTypeFilter: WildcardCardType.NonLeaderUnit,
                    zoneFilter: WildcardZoneName.AnyArena,
                    cardCondition: (card, context) => card.controller !== context.player && this.isReadyNonLeaderUnit(card) &&
                      this.otherPlayers(context).every((player) => player.getArenaUnits().some((unit) => this.isReadyNonLeaderUnit(unit))),
                    multiSelectCardCondition: (card, selectedCards) => !selectedCards.some((selected) => selected.controller === card.controller),
                    immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => this.rotateChosenUnits(context, AbilityHelper)),
                }
            },
        });
    }

    /** Every player still in the game but the one playing this, a teammate too */
    private otherPlayers(context: AbilityContext): Player[] {
        return context.player.playersInTurnOrder.slice(1);
    }

    private isReadyNonLeaderUnit(card: Card): boolean {
        return card.isNonLeaderUnit() && card.canBeExhausted() && !card.exhausted;
    }

    /**
     * Each player takes control of the chosen unit controlled by the player to their right: each chosen unit moves one seat
     * on in turn order (the player to its controller's left). With two players the units are exchanged. At the start of
     * the regroup phase each owner takes back each of their chosen units.
     */
    private rotateChosenUnits(context: AbilityContext, AbilityHelper: IAbilityHelper): GameSystem[] {
        const players = context.player.playersInTurnOrder;
        const chosenUnits = [context.targets.ownUnit, ...Helpers.asArray(context.targets.otherUnits)];
        const unitOf = (player: Player) => chosenUnits.find((unit) => unit.controller === player);

        const takeControl = players.map((player, index) => AbilityHelper.immediateEffects.takeControlOfUnit({
            target: unitOf(player),
            newController: players[(index + 1) % players.length],
        }));
        const returnToOwners = chosenUnits.map((unit) => AbilityHelper.immediateEffects.delayedCardEffect({
            title: 'Owner takes control',
            target: unit,
            when: {
                onPhaseStarted: (context) => context.phase === PhaseName.Regroup
            },
            immediateEffect: AbilityHelper.immediateEffects.takeControlOfUnit({
                newController: unit.owner,
                excludeLeaderUnit: false
            })
        }));

        return [...takeControl, ...returnToOwners];
    }
}
