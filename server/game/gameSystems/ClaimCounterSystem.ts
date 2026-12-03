import type { AbilityContext } from '../core/ability/AbilityContext.js';
import { ClaimCounterType, DamageType, EventName } from '../core/Constants.js';
import type { IPlayerTargetSystemProperties } from '../core/gameSystem/PlayerTargetSystem.js';
import { PlayerTargetSystem } from '../core/gameSystem/PlayerTargetSystem.js';
import type { Player } from '../core/Player.js';
import { Contract } from '../core/utils/Contract.js';
import { CreateCreditTokenSystem } from './CreateCreditTokenSystem.js';
import { DamageSystem } from './DamageSystem.js';
import { DrawSystem } from './DrawSystem.js';
import { HealSystem } from './HealSystem.js';
import { ClaimPlanCounterPutOnBottomSystem } from './ClaimPlanCounterPutOnBottomSystem.js';

export interface IClaimCounterProperties extends IPlayerTargetSystemProperties {
    counterType: ClaimCounterType;
}

const eventNameByCounterType: Record<ClaimCounterType, EventName> = {
    [ClaimCounterType.Initiative]: EventName.OnClaimInitiative,
    [ClaimCounterType.Plan]: EventName.OnPlanCounterClaimed,
    [ClaimCounterType.Blast]: EventName.OnBlastCounterClaimed,
    [ClaimCounterType.Credit]: EventName.OnCreditCounterClaimed,
    [ClaimCounterType.Restore]: EventName.OnRestoreCounterClaimed,
};

/** Handles claiming any of the action-phase claim counters (Initiative, Plan, Blast, and the house rules' Credit and Restore). */
export class ClaimCounterSystem<TContext extends AbilityContext = AbilityContext>
    extends PlayerTargetSystem<TContext, IClaimCounterProperties> {
    public override readonly name = 'claimCounter';

    public override get eventName(): EventName {
        Contract.assertNotNullLike(this.properties?.counterType, 'ClaimCounterSystem requires a counterType property');
        return eventNameByCounterType[this.properties.counterType];
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    public override eventHandler(event: any): void {
        const player = event.player as Player;

        event.context.game.setCounterClaimer(event.counterType as ClaimCounterType, player);
        player.passedActionPhase = true;
    }

    protected override addPropertiesToEvent(event, player: Player, context: TContext, additionalProperties: Partial<IClaimCounterProperties> = {}): void {
        super.addPropertiesToEvent(event, player, context, additionalProperties);

        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        event.counterType = properties.counterType;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    protected override updateEvent(event: any, player: Player, context: TContext, additionalProperties: Partial<IClaimCounterProperties>): void {
        super.updateEvent(event, player, context, additionalProperties);

        const properties = this.generatePropertiesFromContext(context, additionalProperties);

        switch (properties.counterType) {
            case ClaimCounterType.Plan:
                // The draw fires first as a contingent of OnPlanCounterClaimed, then the put-on-bottom
                // prompt fires as a subsequent contingent — ensuring the player sees their drawn card
                // before deciding which card to return to the bottom of their deck. Both must stay as
                // contingents (rather than independent top-level resolves) so this event window's own
                // triggered-ability resolution — e.g. Rey/Seasoned Fleet Admiral's "a card was drawn"
                // triggers — happens after the put-on-bottom prompt, not before it.
                event.setContingentEventsGenerator(() => [
                    new DrawSystem({ amount: 1 }).generateRetargetedEvent(player, context),
                    new ClaimPlanCounterPutOnBottomSystem({}).generateRetargetedEvent(player, context),
                ]);
                break;
            case ClaimCounterType.Blast:
                // 1 damage to each opponent's base (CR 12.5.2a).
                // The base damage fires as a contingent of OnBlastCounterClaimed, so prevention effects
                // (e.g. Close the Shield Gate) and triggers (e.g. Boba Fett) see it as a distinct damage event.
                event.setContingentEventsGenerator(() => player.opponents.map((opponent) =>
                    new DamageSystem({ type: DamageType.Ability, amount: 1 }).generateRetargetedEvent(opponent.base, context)
                ));
                break;
            case ClaimCounterType.Credit:
                // house rule: the claimer creates a Credit token
                event.setContingentEventsGenerator(() => [
                    new CreateCreditTokenSystem({ amount: 1 }).generateRetargetedEvent(player, context)
                ]);
                break;
            case ClaimCounterType.Restore:
                // house rule: 1 damage is healed from the claimer's base
                event.setContingentEventsGenerator(() => [
                    new HealSystem({ amount: 1 }).generateRetargetedEvent(player.base, context)
                ]);
                break;
            case ClaimCounterType.Initiative:
                // No contingent events.
                break;
            default:
                Contract.fail(`Unknown counter type: ${properties.counterType}`);
        }
    }
}
