import type { AbilityContext } from '../../core/ability/AbilityContext';
import { TriggeredAbilityBase } from '../../core/ability/TriggeredAbility';
import type { Card } from '../../core/card/Card';
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import { EventName, KeywordName, RelativePlayer, SubStepCheck, WildcardZoneName } from '../../core/Constants';
import { GameEvent } from '../../core/event/GameEvent';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { Contract } from '../../core/utils/Contract';
import { TextHelper } from '../../core/utils/TextHelper';
import type { IDefeatSource } from '../../IDamageOrDefeatSource';
import { DefeatSourceType } from '../../IDamageOrDefeatSource';
import type { ITriggeredAbilityBaseProps } from '../../Interfaces';
import type { IResolvingPlayerChoice } from '../../core/ability/PlayerOrCardAbility';

import { registerState } from '../../core/GameObjectUtils';

export type IResolvedBountyProperties = Omit<ITriggeredAbilityBaseProps, 'canBeTriggeredBy'> & {
    bountySource?: IUnitCard;
};

/**
 * Extension of {@link TriggeredAbilityBase} to handle bounties. The major difference is that it emits an
 * `onBountyCollected` event with the properties for the bounty ability (used for Bossk leader ability).
 * This event is emitted regardless of whether the bounty's actual effects will change game state.
 */
@registerState()
export class BountyAbility extends TriggeredAbilityBase {
    public readonly keyword: KeywordName = KeywordName.Bounty;

    private readonly bountyProperties: IResolvedBountyProperties;

    public constructor(
        game: Game,
        card: Card,
        properties: Omit<ITriggeredAbilityBaseProps, 'canBeTriggeredBy'>,
    ) {
        Contract.assertTrue(card.isUnit() || card.isDeployableLeader());

        const { title, optional } = properties;

        const fullProps = {
            ...properties,
            title: `Collect ${TextHelper.Bounty}: ${title}`,
            // 7.5.13.E : Resolving a Bounty ability is optional. If a player chooses not to resolve a Bounty ability, they are not considered to have collected that Bounty.
            // however, we do allow overriding the optional behavior in some special cases (e.g. for readying resources or Bossk ability)
            optional: optional ?? true,
            when: {
                onCardDefeated: (event, context) => event.card === context.source,
                onCardCaptured: (event, context) => event.card === context.source
            },
            canBeTriggeredBy: RelativePlayer.Opponent,
            zoneFilter: WildcardZoneName.AnyArena
        };

        super(game, card, fullProps);

        this.canResolveWithoutLegalTargets = true;

        this.bountyProperties = { ...properties, bountySource: card };
    }

    /**
     * Only one opponent collects a Bounty. With more than two players it is the opponent who defeated or captured the
     * unit (CR 7.5.13g). If its controller defeated or captured it (or nobody was responsible), the controller chooses an
     * opponent to collect it (7.5.13f), and if their teammate did, the teammate chooses (2v2): until they choose, the
     * trigger is theirs (see getResolvingPlayerChoice). With one opponent that is simply the opponent.
     */
    protected override controllerMeetsRequirements(context): boolean {
        const collector = this.getBountyCollector(context);
        if (collector) {
            return super.controllerMeetsRequirements(context) && context.player === collector;
        }

        return context.resolvingPlayerChosen
            ? this.getPossibleCollectors(context).includes(context.player)
            : context.player === this.getCollectorChooser(context);
    }

    public override getResolvingPlayerChoice(context: AbilityContext): IResolvingPlayerChoice | null {
        if (context.resolvingPlayerChosen || this.getBountyCollector(context)) {
            return null;
        }

        return {
            chooser: this.getCollectorChooser(context),
            choices: this.getPossibleCollectors(context),
            promptTitle: `Choose an opponent to collect the ${this.bountyProperties.title} bounty on ${this.card.title}`,
        };
    }

    private getUnitController(context): Player {
        return context.event?.lastKnownInformation?.controller ?? this.card.controller;
    }

    /** The players who defeated or captured the unit: two if it attacked units of two players, and those defeated it */
    private getResponsiblePlayers(context): Player[] {
        const event = context.event;

        if (event?.name === EventName.OnCardCaptured) {
            return [event.context?.player];
        }
        if (event?.name !== EventName.OnCardDefeated) {
            return [];
        }

        const defeatSource: IDefeatSource | undefined = event.defeatSource;
        if (defeatSource?.type === DefeatSourceType.Attack && defeatSource.damageDealtBy.length > 1) {
            return defeatSource.damageDealtBy.map((unit) => defeatSource.attack.getDefendingPlayerOf(unit));
        }
        return defeatSource?.player ? [defeatSource.player] : [];
    }

    /** The opponents who may collect the Bounty: those who defeated or captured the unit, or else any of them */
    private getPossibleCollectors(context): Player[] {
        const opponents = this.getUnitController(context).opponents;
        const responsiblePlayers = this.getResponsiblePlayers(context);
        const responsibleOpponents = opponents.filter((opponent) => responsiblePlayers.includes(opponent));

        return responsibleOpponents.length > 0 ? responsibleOpponents : opponents;
    }

    /** Who chooses between several possible collectors: the unit's controller, or the teammate who defeated or captured it */
    private getCollectorChooser(context): Player {
        const unitController = this.getUnitController(context);

        return this.getResponsiblePlayers(context).find((player) => unitController.isFriendlyTo(player)) ?? unitController;
    }

    /** The opponent who collects the Bounty, or undefined when one of several is to be chosen */
    private getBountyCollector(context): Player | undefined {
        const possibleCollectors = this.getPossibleCollectors(context);
        return possibleCollectors.length === 1 ? possibleCollectors[0] : undefined;
    }

    // Bounty abilities always have some game effect because we always do "collecting the bounty" / emitting the onBountyCollected event
    public override hasAnyLegalEffects(context, includeSubSteps = SubStepCheck.None) {
        return true;
    }

    public override queueEventsForSystems(context: AbilityContext) {
        super.queueEventsForSystems(context);

        const bountyEvent = new GameEvent(
            EventName.OnBountyCollected,
            context,
            {
                card: this.card,
                bountyProperties: this.bountyProperties
            }
        );

        context.events.push(bountyEvent);
    }

    public override displayMessage(context: AbilityContext): void {
        return super.displayMessage(context, `collects the "${this.bountyProperties.title}" bounty on`);
    }
}
