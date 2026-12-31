import type { AbilityContext } from '../core/ability/AbilityContext';
import { WildcardCardType } from '../core/Constants';
import type { ICardTargetSystemProperties } from '../core/gameSystem/CardTargetSystem';
import { Helpers } from '../core/utils/Helpers';
import type { ITakeControlOfUnitProperties } from './TakeControlOfUnitSystem';
import { TakeControlOfUnitSystem } from './TakeControlOfUnitSystem';

/**
 * "Its owner takes control of it", for the end of an effect that gave another player control of a unit. That unit may have become
 * an upgrade since (e.g. a Pilot attached with Corvus): its owner then takes control of the upgrade, which stays where it is.
 *
 * With several targets, they all must have the same owner.
 */
export class OwnerTakesControlSystem<TContext extends AbilityContext = AbilityContext> extends TakeControlOfUnitSystem<TContext> {
    protected override readonly targetTypeFilter = [WildcardCardType.Unit, WildcardCardType.Upgrade];

    public constructor(propertiesOrFactory: ICardTargetSystemProperties | ((context: TContext) => ICardTargetSystemProperties)) {
        super(propertiesOrFactory as ITakeControlOfUnitProperties | ((context: TContext) => ITakeControlOfUnitProperties));
    }

    public override generatePropertiesFromContext(context: TContext, additionalProperties?: Partial<ITakeControlOfUnitProperties>): ITakeControlOfUnitProperties {
        const properties = super.generatePropertiesFromContext(context, additionalProperties);

        properties.newController = Helpers.asArray(properties.target)[0]?.owner;

        // it may have become a leader unit since: by rule it's then defeated instead of changing control
        properties.excludeLeaderUnit = false;

        return properties;
    }
}
