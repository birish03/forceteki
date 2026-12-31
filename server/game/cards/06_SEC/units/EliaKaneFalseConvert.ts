import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { TargetMode } from '../../../core/Constants';
import type { Card } from '../../../core/card/Card';
import { Helpers } from '../../../core/utils/Helpers';
import { choicesOfEnemyResources } from '../../../core/utils/PlayerChoices';

export default class EliaKaneFalseConvert extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '9039562488',
            internalName: 'elia-kane#false-convert'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper): void {
        registrar.addWhenPlayedAbility({
            title: 'Look at 3 enemy resources',
            targetResolver: {
                mode: TargetMode.Select,
                activePromptTitle: 'Choose whose resources to look at',
                choices: (context) => choicesOfEnemyResources(context, 3, 'Look at', (shares) => AbilityHelper.immediateEffects.randomSelection({
                    pools: shares.map(({ player, amount }) => ({ targets: player.resources, count: amount })),
                    innerSystem: AbilityHelper.immediateEffects.lookAtAndSelectCard((lookAtContext) => ({
                        activePromptTitle: 'Select an enemy resource to defeat. If you do, its controller puts the top card of their deck into play as a resource and readies it.',
                        displayTextByCardUuid: this.exhaustedStates(Helpers.asArray(lookAtContext.targets.randomTarget)),
                        immediateEffect: AbilityHelper.immediateEffects.simultaneous(() => {
                            const controller = lookAtContext.selectedPromptCards[0]?.controller;
                            return [
                                AbilityHelper.immediateEffects.defeat(),
                                AbilityHelper.immediateEffects.resourceCard({
                                    targetPlayer: controller,
                                    target: controller?.getTopCardOfDeck(),
                                    readyResource: true,
                                }),
                            ];
                        })
                    }))
                }))
            }
        });
    }

    /** Whether each resource is ready, and with several opponents whose it is */
    private exhaustedStates(resources: Card[]): Map<string, string> {
        return new Map(resources.map((card) => {
            const state = card.canBeExhausted() && card.exhausted ? 'Exhausted' : 'Ready';
            return [card.uuid, card.controller.opponents.length > 1 ? `${card.controller.name}: ${state}` : state];
        }));
    }
}