import type { Game } from '../Game';
import type { Card } from '../card/Card';
import { Contract } from '../utils/Contract';
import { AbilityRestriction, EffectName, KeywordName } from '../Constants';
import type { IAttackableCard } from '../card/CardInterfaces';
import type { IUnitCard } from '../card/propertyMixins/UnitProperties';
import type { Player } from '../Player';
import type { AbilityContext } from '../ability/AbilityContext';

export enum RelativeDamageTiming {
    AttackerBeforeDefender = 'attackerBeforeDefender',
    DefenderBeforeAttacker = 'defenderBeforeAttacker',
    Simultaneous = 'simultaneous',
    Conflict = 'conflict'
}

export class Attack {
    private readonly game: Game;
    public readonly attackingPlayer: Player;
    public readonly id: number;
    public readonly isAmbush: boolean;
    public readonly targetInPlayMap = new Map<IAttackableCard, number>();

    private _attacker: IUnitCard;
    private _attackerInPlayId: number;
    private attackerCombatDamageOverride?: (attack: Attack, context: AbilityContext) => number;
    private unitControllersChanged = new Set<IAttackableCard>();
    private targets: IAttackableCard[];

    /** The defending player for each target: its controller when the attack was declared, or a later one (CR 11.4.5) */
    private readonly targetControllers: Map<IAttackableCard, Player>;

    /** The attack this one is nested in, if any (e.g. a unit with Ambush that enters play during an attack) */
    public previousAttack: Attack | null = null;

    public constructor(
        game: Game,
        attacker: IUnitCard,
        targets: IAttackableCard[],
        isAmbush: boolean = false,
        attackerCombatDamageOverride?: (attack: Attack, context: AbilityContext) => number,
    ) {
        Contract.assertTrue(attacker.isInPlay(), `Attempting to construct an Attack but designated attacker ${attacker.internalName} is not in play`);

        const notInPlayTargets = targets.filter((target) => !target.isBase() && !target.isInPlay());
        Contract.assertTrue(notInPlayTargets.length === 0, `Attempting to construct an Attack but the following targets are not in play: ${notInPlayTargets.map((target) => target.internalName).join(', ')}`);

        this.id = game.getNextAttackId();

        this.game = game;
        this._attacker = attacker;
        this.attackingPlayer = attacker.controller;
        this.targets = targets;
        this.targetControllers = new Map(targets.map((target) => [target, target.controller]));
        this.targetInPlayMap = new Map(targets.filter((target) => target.isUnit()).map((target) => [target, target.inPlayId]));
        this.attackerCombatDamageOverride = attackerCombatDamageOverride;

        // we grab the in-play IDs of the attacker and defender cards in case other abilities need to refer back to them later.
        // e.g., to check if the defender was defeated
        this._attackerInPlayId = attacker.inPlayId;

        this.isAmbush = isAmbush;
    }

    public get attacker(): IUnitCard {
        return this._attacker;
    }

    public get attackerInPlayId(): number {
        return this._attackerInPlayId;
    }

    /**
     * Makes `newAttacker` the attacker for the rest of this attack. The previous attacker stops being part of
     * the attack; if it is still in play it stays where it is. Anything tied to the previous attacker's
     * declaration (such as a combat damage override from the ability that initiated the attack) is dropped.
     * The attacking player stays the one who initiated the attack (CR 6.3.1.a), so in 2v2 the new attacker may be the
     * teammate's.
     */
    public replaceAttacker(newAttacker: IUnitCard): void {
        Contract.assertTrue(newAttacker.isInPlay(), `Attempting to replace the attacker with ${newAttacker.internalName} but it is not in play`);
        Contract.assertFalse(newAttacker === this._attacker, `${newAttacker.internalName} is already the attacker`);
        Contract.assertFalse(this.targets.includes(newAttacker), `Attempting to replace the attacker with ${newAttacker.internalName} but it is a target of the attack`);
        Contract.assertTrue(
            this.attackingPlayer.isFriendlyTo(newAttacker.controller),
            `Attempting to replace the attacker with ${newAttacker.internalName} but it is not friendly to the attacking player`
        );

        const previousAttacker = this._attacker;
        if (previousAttacker.isInPlay()) {
            previousAttacker.unsetActiveAttack(this);
        }
        this.unitControllersChanged.delete(previousAttacker);

        this._attacker = newAttacker;
        this._attackerInPlayId = newAttacker.inPlayId;
        this.attackerCombatDamageOverride = undefined;

        newAttacker.setActiveAttack(this);
    }

    public getAttackerCombatDamage(context: AbilityContext): number | null {
        if (this.attacker.hasRestriction(AbilityRestriction.DealCombatDamage)) {
            return null;
        }

        const attackDamage = this.attackerCombatDamageOverride
            ? this.attackerCombatDamageOverride(this, context)
            : this.getUnitPower(this.attacker);

        Contract.assertNonNegative(attackDamage, `Attacker combat damage cannot be negative: ${attackDamage}`);

        return attackDamage;
    }

    /**
     * A unit whose control changes is no longer part of the attack (CR 8.27.3), except for a defender that goes to another
     * enemy of the attacking player: the attack continues, with that player as the defending player (CR 11.4.5).
     */
    public unitChangedController(unit: IAttackableCard): void {
        Contract.assertTrue(
            unit === this.attacker || this.targets.includes(unit),
            `Attempting to register attack controller change for unit ${unit.internalName} that is not part of the attack`
        );

        if (unit !== this.attacker && !this.unitControllersChanged.has(unit) && unit.controller.isOpponentOf(this.attackingPlayer)) {
            this.targetControllers.set(unit, unit.controller);
        } else {
            this.unitControllersChanged.add(unit);
        }
    }

    /**
     * The defending player of an attack on one unit or base. An attack on two units can have a second one, so an ability on
     * "the defending player" that can apply to such an attack uses {@link getDefendingPlayers}.
     */
    public getDefendingPlayer(): Player {
        return this.getDefendingPlayers()[0];
    }

    /**
     * Every defending player: the controller of each unit or base attacked (CR 6.3.1.a). An effect on "the defending player"
     * applies to each of them (Darth Maul, Revenge At Last, attacking units of different opponents; ruling R60).
     */
    public getDefendingPlayers(): Player[] {
        return [...new Set(this.targetControllers.values())];
    }

    /** The defending player for `target`: its controller, or the last one it had in this attack if it has left play since */
    public getDefendingPlayerOf(target: IAttackableCard): Player {
        Contract.assertTrue(this.targetControllers.has(target), `${target.internalName} is not a target of this attack`);
        return this.targetControllers.get(target);
    }

    public getAllTargets(): IAttackableCard[] {
        return this.targets;
    }

    /** Whether a defending unit, or one of two (Darth Maul, Revenge At Last), is still in play and meets the condition */
    public targetIsUnit(condition: (card: IUnitCard) => boolean = () => true): boolean {
        return this.targets.some((target) => target.isUnit() && target.isInPlay() && condition(target));
    }

    /**
     * Get the total combat damage dealt to the attacker by the given targets (all targets by default).
     */
    public getTargetCombatDamage(
        _context: AbilityContext,
        targets: IAttackableCard[] = this.targets
    ): number {
        // If we ever need to override the combat damage for the defender, we can follow the same pattern as attackerCombatDamageOverride
        return targets.reduce((totalDamage: number, target: IAttackableCard): number => {
            if (target.isBase() || target.hasRestriction(AbilityRestriction.DealCombatDamage)) {
                return totalDamage;
            }
            return totalDamage + this.getUnitPower(target);
        }, 0);
    }

    public hasOverwhelm(): boolean {
        return this.attacker.hasSomeKeyword(KeywordName.Overwhelm);
    }

    public attackerDealsCombatDamageFirst(): boolean {
        return this.attacker.hasOngoingEffect(EffectName.DealsCombatDamageFirst);
    }

    /**
     * Determines when the given target deals its combat damage relative to the attacker, based on the
     * "deals combat damage first / last" effects on both units. Returns {@link RelativeDamageTiming.Conflict}
     * if one effect has the attacker deal damage first and another has the target deal damage first, in which
     * case the active player chooses the order.
     */
    public getRelativeDamageTiming(attackTarget: IAttackableCard): RelativeDamageTiming {
        Contract.assertTrue(this.targets.includes(attackTarget), `${attackTarget.internalName} is not a target of this attack`);

        if (attackTarget.isBase()) {
            return RelativeDamageTiming.Simultaneous;
        }

        const attackerDealsFirst =
            this.attacker.hasOngoingEffect(EffectName.DealsCombatDamageFirst) ||
            attackTarget.hasOngoingEffect(EffectName.DealsCombatDamageLast);

        const targetDealsFirst =
            attackTarget.hasOngoingEffect(EffectName.DealsCombatDamageFirst) ||
            this.attacker.hasOngoingEffect(EffectName.DealsCombatDamageLast);

        if (attackerDealsFirst && targetDealsFirst) {
            return RelativeDamageTiming.Conflict;
        }
        if (attackerDealsFirst) {
            return RelativeDamageTiming.AttackerBeforeDefender;
        }
        if (targetDealsFirst) {
            return RelativeDamageTiming.DefenderBeforeAttacker;
        }
        return RelativeDamageTiming.Simultaneous;
    }

    public getLegalTargets(): IAttackableCard[] {
        if (!this.isAttackerLegal()) {
            return [];
        }

        // filter out any defenders that have changed controllers
        return this.targets.filter((target) => !this.unitControllersChanged.has(target));
    }

    public isAttackerLegal(): boolean {
        return this.attacker.isInPlay() && !this.unitControllersChanged.has(this.attacker);
    }

    public isTargetStillInPlay(target: IAttackableCard): boolean {
        return target.isBase() || (
            target.isInPlay() &&
            // If inPlayId has changed, the target has left and re-entered play
            this.targetInPlayMap.get(target) === target.inPlayId
        );
    }

    public isTarget(card: Card): boolean {
        return this.targets.some((target) => target === card && this.isTargetStillInPlay(target));
    }

    /** Whether the card is the attacker or a target of this attack, and hasn't left play since */
    public isInvolved(card: Card): boolean {
        return this.isTarget(card) ||
          (card === this.attacker && this.attacker.isInPlay() && this.attacker.inPlayId === this.attackerInPlayId);
    }

    /** 1 for an attack that isn't nested in another one, 2 for an attack nested in that one, and so on */
    public get nestingDepth(): number {
        return (this.previousAttack?.nestingDepth ?? 0) + 1;
    }

    private getUnitPower(involvedUnit: IUnitCard): number {
        Contract.assertTrue(involvedUnit.isInPlay(), `Unit ${involvedUnit.title} zone is ${involvedUnit.zoneName}, cannot participate in combat`);

        return involvedUnit.getPower();
    }
}
