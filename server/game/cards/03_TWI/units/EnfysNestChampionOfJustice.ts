import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';

export default class EnfysNestChampionOfJustice extends NonLeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '8414572243',
            internalName: 'enfys-nest#champion-of-justice',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addTriggeredAbility({
            title: 'Return an enemy non-leader unit with less power than this unit to its owner\'s hand',
            when: {
                whenPlayed: true,
                onAttack: true,
            },
            optional: true,
            targetResolver: {
                controller: RelativePlayer.Opponent,
                // last known: a second copy may be defeated for uniqueness before its When Played ability resolves
                cardCondition: (card, context) => card.isNonLeaderUnit() &&
                  card.getPower() < cardStates.getLastKnownProperties(context.source).asUnit()
                      .asInPlay().power,
                immediateEffect: AbilityHelper.immediateEffects.returnToHand()
            }
        });
    }
}
