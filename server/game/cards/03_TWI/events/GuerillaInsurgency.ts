import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { GameStateChangeRequired, ZoneName } from '../../../core/Constants';

export default class GuerillaInsurgency extends EventCard {
    protected override getImplementationId() {
        return {
            id: '7235023816',
            internalName: 'guerilla-insurgency',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Each player defeats a resource they control and discards 2 cards from their hand. Deal 4 damage to each ground unit',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => [
                // each player chooses one of their own resources
                ...context.player.playersInTurnOrder.map((player) => AbilityHelper.immediateEffects.selectCard({
                    controller: player,
                    player,
                    zoneFilter: ZoneName.Resource,
                    mustChangeGameState: GameStateChangeRequired.MustFullyResolve,
                    activePromptTitle: 'Defeat a resource you control',
                    effect: 'make {0} defeat a resource',
                    effectArgs: () => [player.name],
                    immediateEffect: AbilityHelper.immediateEffects.defeat()
                })),
                AbilityHelper.immediateEffects.discardCardsFromOwnHand((context) => ({
                    target: context.game.getPlayers(),
                    amount: 2
                })),
                AbilityHelper.immediateEffects.damage((context) => ({
                    amount: 4,
                    target: context.game.getPlayers().reduce((units, player) => units.concat(player.getArenaUnits({ arena: ZoneName.GroundArena })), [])
                }))
            ])
        });
    }
}
