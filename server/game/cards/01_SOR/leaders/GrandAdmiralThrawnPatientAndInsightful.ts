import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IBasicAbilityRegistrar, ILeaderUnitAbilityRegistrar, ILeaderUnitLeaderSideAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { ILeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { PhaseName, TargetMode } from '../../../core/Constants';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { choicesForEachPlayer } from '../../../core/utils/PlayerChoices';

export default class GrandAdmiralThrawnPatientAndInsightful extends LeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '1951911851',
            internalName: 'grand-admiral-thrawn#patient-and-insightful',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        this.addLookTrigger(registrar, AbilityHelper);

        registrar.addActionAbility({
            title: 'Reveal the top card of any player\'s deck',
            cost: [AbilityHelper.costs.abilityActivationResourceCost(1), AbilityHelper.costs.exhaustSelf()],
            targetResolver: {
                mode: TargetMode.Select,
                showUnresolvable: true,
                choices: (context) => this.revealTopCardChoices(context, AbilityHelper)
            },
            ifYouDo: (ifYouDoContext) => ({
                title: 'Exhaust a unit that costs the same as or less than the revealed card',
                targetResolver: {
                    cardCondition: (card) => card.isUnit() && card.cost <= ifYouDoContext.events[0].card[0].cost,
                    immediateEffect: AbilityHelper.immediateEffects.exhaust()
                }
            })
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        this.addLookTrigger(registrar, AbilityHelper);

        registrar.addOnAttackAbility({
            title: 'Reveal the top card of any player\'s deck',
            optional: true,
            targetResolver: {
                mode: TargetMode.Select,
                showUnresolvable: true,
                choices: (context) => this.revealTopCardChoices(context, AbilityHelper)
            },
            ifYouDo: (ifYouDoContext) => ({
                title: 'Exhaust a unit that costs the same as or less than the revealed card',
                targetResolver: {
                    cardCondition: (card) => card.isUnit() && card.cost <= ifYouDoContext.events[0].card[0].cost,
                    immediateEffect: AbilityHelper.immediateEffects.exhaust()
                }
            })
        });
    }

    /** "Reveal the top card of any player's deck": every player's deck in one prompt (Twin Suns) */
    private revealTopCardChoices(context: AbilityContext, AbilityHelper: IAbilityHelper) {
        return choicesForEachPlayer(context, {
            self: 'Reveal the top card of your deck',
            onlyOpponent: 'Reveal the top card of the opponent\'s deck',
            named: (playerName) => `Reveal the top card of ${playerName}'s deck`,
        }, (player) => AbilityHelper.immediateEffects.reveal({ target: player.getTopCardOfDeck() }));
    }

    private addLookTrigger(registrar: IBasicAbilityRegistrar<ILeaderUnitCard>, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Look at the top card of each player\'s deck',
            when: {
                onPhaseStarted: (event) => event.phase === PhaseName.Action
            },
            immediateEffect: AbilityHelper.immediateEffects.lookAt((context) => {
                const target = [];
                const displayTextByCardUuid = new Map<string, string>();

                this.checkAddTopCard(context.player.getTopCardOfDeck(), 'Yourself', target, displayTextByCardUuid);
                // then every other player's, each named when there are several
                const otherPlayers = context.player.playersInTurnOrder.filter((player) => player !== context.player);
                for (const player of otherPlayers) {
                    this.checkAddTopCard(player.getTopCardOfDeck(), otherPlayers.length === 1 ? 'Opponent' : player.name, target, displayTextByCardUuid);
                }

                return { target, displayTextByCardUuid, useDisplayPrompt: true };
            })
        });
    }

    private checkAddTopCard(card, title, targetsList, displayTextByCardUuid) {
        if (card != null) {
            targetsList.push(card);
            displayTextByCardUuid.set(card.uuid, title);
        }
    }
}
