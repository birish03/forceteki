import type { Card } from '../card/Card';
import { Contract } from '../utils/Contract';
import { AbilityContext, type IAbilityContextProperties } from './AbilityContext';
import type { TriggeredAbilityBase } from './TriggeredAbility';
import type { ILastKnownUnitInPlayProperties } from '../lki/CardPropertiesInterfaces';

export interface ITriggeredAbilityContextProperties extends IAbilityContextProperties {
    // TODO: rename this to "triggeringEvent"
    event: any;
    overrideTitle?: string;

    /**
     * True if this ability was manually activated by a game system (e.g., UseWhenDefeatedSystem)
     * rather than being naturally triggered by a game event through the normal event handler flow.
     */
    retriggeredByAbility?: boolean;

    /** The identity the source card had when the ability was triggered. The card's identity now if not given. */
    sourceIdentityId?: number;
}

export class TriggeredAbilityContext<TSource extends Card = Card> extends AbilityContext<TSource> {
    public readonly event: any;
    public declare readonly ability: TriggeredAbilityBase;
    public readonly retriggeredByAbility: boolean;
    public readonly sourceIdentityId: number;

    private _overrideTitle: string = null;

    public get overrideTitle(): string | null {
        return this._overrideTitle;
    }

    public constructor(properties: ITriggeredAbilityContextProperties) {
        super(properties);
        this.event = properties.event;
        this._overrideTitle = properties.overrideTitle;
        this.retriggeredByAbility = properties.retriggeredByAbility || false;
        this.sourceIdentityId = properties.sourceIdentityId ?? this.source.identityId;
    }

    /**
     * "This unit", for its power, damage and so on: as it is now, or as it last was if it has left play since the ability was triggered.
     * The ability still resolves in that case (SWU 7.6.3), with last known information (SWU 8.11). Works wherever the card is by now,
     * its owner's hand and deck included.
     */
    public get thisUnit(): ILastKnownUnitInPlayProperties {
        const ref = this.game.lkiRegistry.getFormerIdentity(this.source, this.sourceIdentityId);
        return this.game.cardStates.getLastKnownProperties(ref).asUnit()
            .asInPlay();
    }

    public setOverrideTitle(title: string) {
        Contract.assertIsNullLike(this._overrideTitle, () => `Override title has already been set to ${this._overrideTitle}`);
        this._overrideTitle = title;
    }

    public override isTriggered(): this is TriggeredAbilityContext<TSource> {
        return true;
    }

    public override createCopy(newProps: unknown) {
        return new TriggeredAbilityContext<TSource>(Object.assign(this.getProps(), newProps));
    }

    public override getProps() {
        return Object.assign(super.getProps(), { event: this.event, overrideTitle: this.overrideTitle, retriggeredByAbility: this.retriggeredByAbility, sourceIdentityId: this.sourceIdentityId });
    }

    public cancel() {
        this.event.cancel();
    }
}
