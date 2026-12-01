import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { PhaseName, WildcardCardType } from '../../../core/Constants';

export default class SeasonedFleetAdmiral extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '8247495024',
            internalName: 'seasoned-fleet-admiral',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Give an Experience token to a unit',
            chooseOpponent: true,
            collectiveTrigger: true,
            when: {
                onCardsDrawn: (event, context) => event.player === context.getOpponent() && context.game.currentPhase === PhaseName.Action,
            },
            optional: true,
            targetResolver: {
                cardTypeFilter: WildcardCardType.Unit,
                immediateEffect: AbilityHelper.immediateEffects.giveExperience()
            }
        });
    }
}
