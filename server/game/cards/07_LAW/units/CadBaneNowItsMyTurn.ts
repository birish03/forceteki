import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { EventName } from '../../../core/Constants';
import type { Player } from '../../../core/Player';
import type { GameSystem } from '../../../core/gameSystem/GameSystem';

export default class CadBaneNowItsMyTurn extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '6583665254',
            internalName: 'cad-bane#now-its-my-turn',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'Defeat any number of friendly Credit tokens',
            // in 2v2 the teammate's Credit tokens are friendly too, so there is a number for each of the two players
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => [context.player, ...context.player.teammates]
                .filter((player) => player.creditTokenCount > 0)
                .map((player) => this.defeatAnyNumberOfCredits(player, context, AbilityHelper))),
            ifYouDo: (ifYouDoContext) => ({
                title: 'Give an Experience token to this unit for each Credit defeated this way',
                immediateEffect: AbilityHelper.immediateEffects.giveExperience({
                    amount: ifYouDoContext.events
                        .filter((event) => event.name === EventName.OnCardDefeated && event.card.isCreditToken())
                        .length,
                }),
            })
        });
    }

    private defeatAnyNumberOfCredits<TContext extends AbilityContext>(player: Player, context: TContext, AbilityHelper: IAbilityHelper): GameSystem<TContext> {
        const choiceName = `credits_${player.id}`;
        const whose = player === context.player ? 'your' : `${player.name}'s`;

        return AbilityHelper.immediateEffects.chooseNumber<TContext>({
            name: choiceName,
            activePromptTitle: `Defeat any number of ${context.player.teammates.length === 0 ? 'friendly' : whose} Credit tokens`,
            logSelection: false,
            min: 0,
            max: player.creditTokenCount,
            immediateEffect: AbilityHelper.immediateEffects.defeat<TContext>((defeatContext) => ({
                target: player.baseZone.credits.slice(0, Number(defeatContext.selects[choiceName]?.choice ?? 0))
            }))
        });
    }
}
