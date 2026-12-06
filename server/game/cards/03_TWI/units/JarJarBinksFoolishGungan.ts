import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { Card } from '../../../core/card/Card';

export default class JarJarBinksFoolishGungan extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '9216621233',
            internalName: 'jar-jar-binks#foolish-gungan',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'Deal 2 damage to a random unit or base',
            immediateEffect: AbilityHelper.immediateEffects.randomSelection((context) => ({
                target: this.getAllTargets(context),
                innerSystem: AbilityHelper.immediateEffects.damage({
                    amount: 2
                })
            }))
        });
    }

    private getAllTargets(context: AbilityContext): Card[] {
        // every player's units and bases, in the order the random pick has always used: units first, then the other players'
        // bases (with teammates in 2v2 Twin Suns), then yours
        const players = context.player.playersInTurnOrder;
        const otherPlayers = players.filter((player) => player !== context.player);
        return [...players.flatMap((player) => player.getArenaUnits()), ...otherPlayers.map((player) => player.base), context.player.base];
    }
}
