import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EventName, PhaseName } from '../../../core/Constants';
import type { TriggeredAbilityContext } from '../../../core/ability/TriggeredAbilityContext';
import type { Player } from '../../../core/Player';

export default class CrosshairIveChanged extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '5410512027',
            internalName: 'crosshair#ive-changed'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Each player draws a card',
            when: {
                onDamageDealt: (event, context) =>
                    !event.willDefeat &&
                    event.card === context.source
            },
            immediateEffect: abilityHelper.immediateEffects.draw((context) => ({
                target: context.game.getPlayers()
            }))
        });

        registrar.addTriggeredAbility({
            title: 'Deal 2 damage to opponent\'s base',
            collectiveTrigger: true,
            when: {
                onCardsDrawn: (event, context) =>
                    context.player.isOpponentOf(event.player) && context.game.currentPhase === PhaseName.Action,
            },
            // each opponent who drew in this batch of draws takes 2 damage to their own base
            immediateEffect: abilityHelper.immediateEffects.damage((context) => ({
                amount: 2,
                target: this.opponentsWhoDrew(context).map((opponent) => opponent.base)
            }))
        });
    }

    private opponentsWhoDrew(context: TriggeredAbilityContext): Player[] {
        const events: any[] = context.event.window?.events ?? [context.event];
        const players = events
            .filter((event) => event.name === EventName.OnCardsDrawn && context.player.isOpponentOf(event.player))
            .map((event) => event.player as Player);
        return [...new Set(players)];
    }
}
