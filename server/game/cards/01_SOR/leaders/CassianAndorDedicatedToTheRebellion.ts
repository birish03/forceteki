import type { IAbilityHelper } from '../../../AbilityHelper';
import type { ILeaderUnitAbilityRegistrar, ILeaderUnitLeaderSideAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { CardType } from '../../../core/Constants';
import type { StateWatcherRegistrar } from '../../../core/stateWatcher/StateWatcherRegistrar';
import type { Player } from '../../../core/Player';
import type { DamageDealtThisPhaseWatcher } from '../../../stateWatchers/DamageDealtThisPhaseWatcher';

export default class CassianAndorDedicatedToTheRebellion extends LeaderUnitCard {
    private damageDealtThisPhaseWatcher: DamageDealtThisPhaseWatcher;

    protected override getImplementationId() {
        return {
            id: '3187874229',
            internalName: 'cassian-andor#dedicated-to-the-rebellion',
        };
    }

    protected override setupStateWatchers(registrar: StateWatcherRegistrar, AbilityHelper: IAbilityHelper): void {
        this.damageDealtThisPhaseWatcher = AbilityHelper.stateWatchers.damageDealtThisPhase();
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addActionAbility({
            title: 'If you\'ve dealt 3 or more damage to an enemy base this phase, draw a card.',
            cost: [AbilityHelper.costs.abilityActivationResourceCost(1), AbilityHelper.costs.exhaustSelf()],
            immediateEffect: AbilityHelper.immediateEffects.conditional({
                condition: (context) => this.hasDealtThreeDamageToAnEnemyBase(context.player),
                onTrue: AbilityHelper.immediateEffects.draw((context) => ({ target: context.player })),
            })
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Draw a card',
            collectiveTrigger: true,
            optional: true,
            when: {
                onDamageDealt: (event, context) =>
                    event.card.isBase() &&
                    context.player.isOpponentOf(event.card.controller) &&
                    event.damageSource.player === context.player
            },
            immediateEffect: AbilityHelper.immediateEffects.draw((context) => ({ target: context.player })),
            limit: AbilityHelper.limit.perRound(1)
        });
    }

    /** "3 or more damage to an enemy base" is about one base: the damage to different opponents' bases isn't added up */
    private hasDealtThreeDamageToAnEnemyBase(player: Player): boolean {
        const damageToEnemyBases = this.damageDealtThisPhaseWatcher.getDamageDealtByPlayer(
            player,
            (damage) => damage.targetType === CardType.Base && player.isOpponentOf(damage.targetController)
        );

        return damageToEnemyBases.some((first) =>
            damageToEnemyBases
                .filter((damage) => damage.targetController === first.targetController)
                .reduce((sum, damage) => sum + damage.amount, 0) >= 3
        );
    }
}

