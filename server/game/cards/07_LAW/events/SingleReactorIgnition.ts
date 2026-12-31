import type { IAbilityHelper } from '../../../AbilityHelper';
import type { Player } from '../../../core/Player';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventName } from '../../../core/Constants';
import { EnumHelpers } from '../../../core/utils/EnumHelpers';
import type { AbilityContext } from '../../../core/ability/AbilityContext';

export default class SingleReactorIgnition extends EventCard {
    protected override getImplementationId() {
        return {
            id: '5657954810',
            internalName: 'single-reactor-ignition',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Defeat all units. Deal 1 damage to the opponent\'s base for each defeated unit.',
            immediateEffect: AbilityHelper.immediateEffects.defeat((context) => ({
                target: context.game.getArenaUnits()
            })),
            then: (thenContext) => ({
                title: 'For each enemy unit defeated this way, deal 1 damage to its controller\'s base',
                // each opponent's base takes 1 damage for each of their own units defeated this way
                immediateEffect: AbilityHelper.immediateEffects.simultaneous(
                    thenContext.player.opponents
                        .filter((opponent) => this.getOpponentBaseDamage(thenContext, opponent) > 0)
                        .map((opponent) => AbilityHelper.immediateEffects.damage({
                            target: opponent.base,
                            amount: this.getOpponentBaseDamage(thenContext, opponent)
                        }))
                )
            })
        });
    }

    /** How many of `opponent`'s units this ability defeated */
    private getOpponentBaseDamage(context: AbilityContext, opponent: Player): number {
        return context.events.reduce((damage, event) => {
            // a unit whose defeat was prevented or replaced (L3-37 attaching to a Vehicle instead) wasn't defeated
            if (event.isResolved && event.name === EventName.OnCardDefeated && event.lastKnownInformation.controller === opponent && EnumHelpers.isUnit(event.lastKnownInformation.type)) {
                return damage + 1;
            }
            return damage;
        }, 0);
    }
}
