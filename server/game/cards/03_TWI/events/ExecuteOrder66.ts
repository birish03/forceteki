import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { Trait, WildcardCardType } from '../../../core/Constants';
import type { IAbilityHelper } from '../../../AbilityHelper';
import { TextHelper } from '../../../core/utils/TextHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { Card } from '../../../core/card/Card';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import type { Player } from '../../../core/Player';
import { DamageSystem } from '../../../gameSystems/DamageSystem';

export default class ExecuteOrder66 extends EventCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '4569767827',
            internalName: 'execute-order-66',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.setEventAbility({
            title: `Deal 6 damage to each ${TextHelper.Trait.Jedi} unit.`,
            immediateEffect: AbilityHelper.immediateEffects.damage((context) => ({
                amount: 6,
                target: this.getJedisInPlay(context)
            })),
            then: (thenContext) => ({
                title: 'For each unit defeated this way, its controller creates a Clone Trooper token.',
                thenCondition: () => thenContext.resolvedEvents.length > 0,
                immediateEffect: AbilityHelper.immediateEffects.simultaneous(
                    thenContext.game.getPlayers().map((player) => this.createCloneTroopers(thenContext, player, AbilityHelper, cardStates))
                )
            })
        });
    }

    /** Every player's Jedi units (with several opponents, all of theirs) */
    private getJedisInPlay(context): Card[] {
        return context.game.getPlayers().flatMap((player) => player.getArenaUnits({ trait: Trait.Jedi, type: WildcardCardType.Unit }));
    }

    private createCloneTroopers(thenContext: AbilityContext<Card>, player: Player, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        // "its controller": whoever controlled the unit when it was defeated, not its owner
        const numberClones = thenContext.resolvedEvents
            .filter((event) => DamageSystem.defeatedUnit(event) && cardStates.getLastKnownProperties(event.card).controller === player)
            .length;

        return AbilityHelper.immediateEffects.createCloneTrooper({
            amount: numberClones,
            target: player
        });
    }
}
