import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { KeywordName, RelativePlayer, TargetMode } from '../../../core/Constants';
import type { Card } from '../../../core/card/Card';
import type { TriggeredAbilityContext } from '../../../core/ability/TriggeredAbilityContext';
import type { Player } from '../../../core/Player';
import { choicesOfEnemyResources } from '../../../core/utils/PlayerChoices';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class ScanningOfficer extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '0505904136',
            internalName: 'scanning-officer',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: `Reveal 3 enemy resources. Defeat each resource with ${TextHelper.Smuggle} that was revealed and replace it with the top card of its controllers deck.`,
            targetResolver: {
                mode: TargetMode.Select,
                activePromptTitle: 'Choose whose resources to reveal',
                choices: (context) => choicesOfEnemyResources(context, 3, 'Reveal', (shares) => AbilityHelper.immediateEffects.randomSelection({
                    pools: shares.map(({ player, amount }) => ({ targets: player.resources, count: amount })),
                    rearrangeResources: true,
                    innerSystem: AbilityHelper.immediateEffects.reveal({
                        useDisplayPrompt: true,
                        promptedPlayer: RelativePlayer.Self
                    })
                }))
            },
            then: (thenContext) => ({
                title: `Defeat each resource with ${TextHelper.Smuggle}`,
                thenCondition: () => thenContext.events[0].cards.some((card) => card.hasSomeKeyword(KeywordName.Smuggle)),
                immediateEffect: AbilityHelper.immediateEffects.simultaneous(() => {
                    const smuggleCards: Card[] = thenContext.events[0].cards.filter((card) => card.hasSomeKeyword(KeywordName.Smuggle));
                    const controllers = new Set<Player>(smuggleCards.map((card) => card.controller));
                    return [
                        AbilityHelper.immediateEffects.defeat<TriggeredAbilityContext<this>>({
                            target: smuggleCards
                        }),
                        // each one's controller replaces it from their own deck
                        ...[...controllers].map((controller) => AbilityHelper.immediateEffects.resourceCard<TriggeredAbilityContext<this>>({
                            targetPlayer: controller,
                            target: controller.getTopCardsOfDeck(smuggleCards.filter((card) => card.controller === controller).length)
                        }))
                    ];
                })
            })
        });
    }
}
