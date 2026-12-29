import type { Attack } from '../../attack/Attack';
import { Contract } from '../../utils/Contract';
import type { CardConstructor } from '../Card';
import type { Player } from '../../Player';
import type { ICardWithPrintedHpProperty } from './PrintedHp';
import { WithPrintedHp } from './PrintedHp';
import type { IDamageSource } from '../../../IDamageOrDefeatSource';
import type { ISerializedCardState } from '../../../Interfaces';
import { EffectName } from '../../Constants';
import { registerStateBase, statePrimitive, stateRef } from '../../GameObjectUtils';

export interface ICardWithDamageProperty extends ICardWithPrintedHpProperty {
    setActiveAttack(attack: Attack);
    unsetActiveAttack(attack: Attack);
    isDefending(): boolean;
    isActiveAttackEnabledForZone(): boolean;

    /** The attack this card is part of. If it's part of an attack and of one nested in it (e.g. by Ambush), the nested one. */
    get activeAttack(): Attack | null;

    /** Every attack this card is part of, the innermost first */
    get activeAttacks(): Attack[];

    /** The attack this card is defending in, if any */
    get attackAsDefender(): Attack | null;
    get damage(): number;
    get remainingHp(): number;

    /** The player responsible for the most recent damage dealt to this card */
    get lastDamagedBy(): Player | null;
    addDamage(amount: number, source: IDamageSource): number;
    removeDamage(amount: number): number;
}

/**
 * Mixin function that adds the `damage` property and corresponding methods to a base class.
 * This is effectively a subclass of the mixin {@link WithPrintedHp}.
 */
export function WithDamage<TBaseClass extends CardConstructor>(BaseClass: TBaseClass) {
    const HpClass = WithPrintedHp(BaseClass);

    @registerStateBase()
    class WithDamage extends HpClass implements ICardWithDamageProperty {
        // This is transitive state and needs to be cleared during any rollback.
        private _activeAttack?: Attack = null;
        @statePrimitive()
        private accessor _attackEnabled = false;

        @statePrimitive()
        private accessor _damage: number | null = null;

        /** The player responsible for the most recent damage dealt to this card (used to find who eliminated a player, CR 12.6.2) */
        @stateRef()
        private accessor _lastDamagedBy: Player | null = null;

        public get lastDamagedBy(): Player | null {
            return this._lastDamagedBy;
        }

        public setActiveAttack(attack: Attack) {
            Contract.assertNotNullLike(attack);
            this.assertPropertyEnabledForZoneBoolean(this._attackEnabled, 'activeAttack');
            this._activeAttack = attack;
        }

        /** Ends this card's part in the attack. It's still part of the attack that one was nested in, if it was before. */
        public unsetActiveAttack(attack: Attack) {
            this.assertPropertyEnabledForZoneBoolean(this._attackEnabled, 'activeAttack');
            if (this._activeAttack === attack) {
                this._activeAttack = this.findAttack(attack.previousAttack, () => true);
            }
        }

        public isDefending(): boolean {
            return this.attackAsDefender !== null;
        }

        public get activeAttack(): Attack | null {
            this.assertPropertyEnabledForZoneBoolean(this._attackEnabled, 'activeAttack');
            return this._activeAttack;
        }

        public get activeAttacks(): Attack[] {
            const attacks: Attack[] = [];
            for (let attack = this.activeAttack; attack !== null; attack = this.findAttack(attack.previousAttack, () => true)) {
                attacks.push(attack);
            }
            return attacks;
        }

        public get attackAsDefender(): Attack | null {
            return this.findAttack(this.activeAttack, (attack) => attack.isTarget(this));
        }

        /** The first attack this card is part of that meets the condition, from the given attack outwards through those it is nested in */
        protected findAttack(innermostAttack: Attack | null, condition: (attack: Attack) => boolean): Attack | null {
            for (let attack = innermostAttack; attack != null; attack = attack.previousAttack) {
                if (attack.isInvolved(this) && condition(attack)) {
                    return attack;
                }
            }
            return null;
        }

        public get damage(): number {
            this.assertPropertyEnabledForZone(this._damage, 'damage');
            return this._damage;
        }

        protected set damage(value: number) {
            this.assertPropertyEnabledForZone(this._damage, 'damage');
            this._damage = value;
        }

        public get remainingHp(): number {
            this.assertPropertyEnabledForZone(this._damage, 'damage');
            return Math.max(0, this.getHp() - this._damage);
        }

        public override canBeDamaged(): this is ICardWithDamageProperty {
            return true;
        }

        /**
         * @param source Metadata about the source of the damage (attack or ability)
         * @returns The amount of damage actually added, anything else is excess damage
         */
        public addDamage(amount: number, source: IDamageSource): number {
            Contract.assertNonNegative(amount);

            // damage source is only needed for tracking cause of defeat on units but we should enforce that it's provided consistently
            Contract.assertNotNullLike(source);

            this.assertPropertyEnabledForZone(this._damage, 'damage');

            if (amount === 0) {
                return 0;
            }
            // if a card can't be defeated by damage (e.g. Chirrut) we consider all damage to have been
            // applied to the card, even if it goes above max hp (important for overwhelm calculation)
            const damageToAdd = this.hasOngoingEffect(EffectName.CannotBeDefeatedByDamage)
                ? amount
                : Math.min(amount, this.remainingHp);

            this.damage += damageToAdd;
            if (damageToAdd > 0) {
                this._lastDamagedBy = source.player ?? null;
            }

            return damageToAdd;
        }

        /** @returns The amount of damage actually removed */
        public removeDamage(amount: number): number {
            Contract.assertNonNegative(amount);
            this.assertPropertyEnabledForZone(this._damage, 'damage');

            if (amount === 0 || this.damage === 0) {
                return 0;
            }

            const damageToRemove = Math.min(amount, this.damage);
            this.damage -= damageToRemove;

            return damageToRemove;
        }

        protected setDamageEnabled(enabledStatus: boolean) {
            this._damage = enabledStatus ? 0 : null;
        }

        public isActiveAttackEnabledForZone(): boolean {
            return this._attackEnabled;
        }

        public override getSummary(activePlayer: Player, overrideHidden: boolean = false) {
            return { ...super.getSummary(activePlayer, overrideHidden), damage: this._damage };
        }

        protected override buildSerializedCardState(): ISerializedCardState {
            const state = super.buildSerializedCardState();
            if (this._damage) {
                state.damage = this._damage;
            }
            return state;
        }

        protected setActiveAttackEnabled(enabledStatus: boolean) {
            if (!enabledStatus) {
                this._activeAttack = null;
            } else {
                Contract.assertIsNullLike(this._activeAttack, `Moved ${this.internalName} to ${this.zoneName} but it has an active attack set`);
            }

            this._attackEnabled = enabledStatus;
        }

        protected override afterSetState(oldState: any) {
            // Active Attack is transitive and should always be null during the start of an action
            this._activeAttack = null;
        }
    }

    return WithDamage;
}

