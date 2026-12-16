import { PhaseName } from '../../core/Constants';
import type { IDeployableLeaderCard } from '../../core/card/LeaderUnitCard';
import type { Player } from '../../core/Player';
import type { BotBoardView } from '../BotBoardView';
import type { IBotBias } from './BotBias';
import { attackPower, baseDamageWeight, eliminationValue, leaderUnitValue, unitValue } from './BotEvaluation';
import { keepPoints, threatPoints } from '../cardSense/CardProfiles';
import { LEARNED_UNIT_VALUES } from './LearnedUnitValues';

// The board score (roadmap Track B, B4 step 3): how good a board is for the bot's side, in the points BotEvaluation uses
// (about one point per point of base damage). The Hard bot plays each of its actions out in a simulation and keeps the
// one whose board scores best, so the score compares boards reached from the same start: what matters is the
// difference between two scores, not a score on its own.

/** What each part of the board score is worth, in points. Tuned by self-play. */
export interface IBoardScoreWeights {

    /** What winning the game is worth, and losing it costs (a shared win counts half) */
    gameOver: number;

    /** A point of base HP on the bot's side lost or healed (an opponent's base is weighed as Normal weighs base damage) */
    ownBaseHp: number;

    /** What losing a base costs: in 2v2 the bot's or its teammate's base, free for all the bot's elimination */
    ownBaseDefeated: number;

    /** A point of attack power of a ready unit on the bot's side, while its player hasn't passed: an attack still to come */
    readyAttack: number;

    /** A ready resource of the bot's, while it hasn't passed: something it can still pay for this phase */
    readyResource: number;

    /**
     * A Credit token of the bot's: it pays 1 of any cost, now or in a later round. Worth more than {@link readyResource},
     * which is lost with the round, so that Hard pays with its resources first; and little next to what a card is worth.
     */
    creditToken: number;

    /** A card in the bot's hand, any card: what each is worth beyond that is {@link cardKeep}'s */
    handCard: number;

    /**
     * How much of what each card in the bot's hand is worth keeping by its profile (cardSense/CardProfiles.ts, `KEEP_POINTS`)
     * to add to {@link handCard}: 0 counts only how many cards there are. Above 0, Hard keeps the cards worth keeping (a
     * board wipe for later) and plays or resources the others first.
     */
    cardKeep: number;

    /** A card in another player's hand: an opponent's counts against the bot, a teammate's for it */
    otherHandCard: number;

    /** A non-token upgrade on a unit, for what it does beyond the power and HP the unit's value already counts */
    upgrade: number;

    /** Having the initiative (the bot's side), for going first in the next round */
    initiative: number;

    /**
     * How much of what claiming a counter later is worth goes to an action that gains the bot something and leaves it in the
     * round ({@link BoardScorer.laterClaim}): at 0 Hard claims the Initiative as soon as that beats any one action, and
     * leaves the rest of them unused. Only where there are several counters to claim.
     */
    laterClaim: number;

    /** A point of attack power of an opponent's ready unit, while they haven't passed, that could reach the bot's side */
    threat: number;

    /**
     * Free for all: how far a rival's units are weighed as damage to their base is, most for the rival who leads and little
     * for one far behind ({@link rivalFocus}): 0 counts every rival's the same, 1 by their whole share. What a card gives the
     * bot and the weakest of them (Count Dooku's leader action) is then worth more to the bot than it costs.
     */
    rivalUnitFocus: number;

    /**
     * Free for all, where the most base HP at the end wins (CR 12.7.1): what a point of base damage is worth for each
     * rival still standing, all of it shared among them by how they stand ({@link rivalFocus}). Only the bot's standing
     * against its best rival decides the game, so damage to a rival is worth most when that rival leads, and little
     * when they are far behind. At 1 it is worth as much in all as a point a rival, as in a game of two, but aimed at
     * the leaders. 0 weighs each opponent's base as in a game of two: a point a point early on, by Normal's weights near
     * the end. In four-player self-play 1 won more than 0 or 1/3, and about as much as 4/3. Then the weight tuner raised
     * it to 1.5, and with {@link readyAttack} at 0.75 Hard looking ahead won 5.4 points more (±3.1) over 1,800 fairly
     * seated games, where 0.75 alone gained no more than chance (TRACK-B-BOTS.md, 2026-12-09, b12).
     */
    rivalBaseDamage: number;

    /**
     * Free for all: how a rival's share of {@link rivalBaseDamage} falls the further their base is behind the leading
     * rival's, in points of base HP. A rival this far behind gets about a third of the leader's share (1/e); near the end,
     * a rival a third as far behind does.
     */
    rivalFocus: number;

    /**
     * How much of each unit's learned value (LearnedUnitValues.ts, from self-play) to add to its value by its stats: 0
     * values every unit by its stats alone, 1 by what it was worth in self-play
     */
    learnedUnitValue: number;

    /**
     * How much of what each unit's lasting abilities are worth by its profile (cardSense/CardProfiles.ts, `THREAT_POINTS`) to
     * add to its value by its stats, on whichever side it is: 0 values units by their stats alone. Above 0, Hard is keener
     * to defeat an opponent's unit whose text makes it dangerous, and to keep its own.
     */
    cardThreat: number;

    /**
     * What an opponent's leader that can still deploy, and that they have the resources for, is worth to them before it
     * does, as a share of its value as a unit: deploying it gains them the rest. At 0 an opponent's deployment, seen when
     * Hard looks ahead to their replies, looks like a whole unit gained from nothing, and outweighs what led to it
     * (clearing their board, say), though their leader would deploy soon anyway. The bot's own side's leaders are not
     * counted: valued so, Hard put off deploying its own leader, and won less (TRACK-B-BOTS.md).
     */
    leaderInReserve: number;
}

export const DEFAULT_BOARD_SCORE_WEIGHTS: Readonly<IBoardScoreWeights> = {
    gameOver: 100,
    ownBaseHp: 1,
    ownBaseDefeated: 30,
    readyAttack: 0.75,
    readyResource: 0.3,
    creditToken: 1,
    handCard: 2,
    cardKeep: 0,
    otherHandCard: 1,
    upgrade: 1,
    initiative: 4,
    laterClaim: 1,
    threat: 1,
    rivalUnitFocus: 1,
    rivalBaseDamage: 1.5,
    rivalFocus: 6,
    learnedUnitValue: 0,
    cardThreat: 0,
    leaderInReserve: 0.5,
};

/** A board score and its parts, each in points, so that a spec or a tuning run can see what moved */
export interface IBoardScore {
    total: number;

    /** The game is over: won or lost */
    outcome: number;

    /** Base damage dealt and taken since the reference board, and bases defeated */
    bases: number;

    /** Units in play on each side, by their value, and their upgrades; leaders that can still deploy */
    units: number;

    /** What the bot's side can still do: ready units and resources while they haven't passed, cards in hand, Credits */
    potential: number;

    /** The initiative */
    counters: number;

    /** Opponents' ready units that can still attack the bot's side this phase (negative) */
    threats: number;
}

/** How each player's base stood on the reference board */
interface IBaseReference {
    hp: number;
    standing: boolean;

    /** What a point of damage to this base is worth (an opponent's) or costs (the bot's side's) */
    weight: number;

    /** What defeating this base (an opponent's) is worth, as Normal weighs it */
    defeatValue: number;
}

/**
 * Scores boards for one bot, against a reference board: the one it is choosing an action on. Base damage is weighed as
 * it stood on the reference board (who was ahead, whose base was lowest), so that every board reached from it is
 * weighed the same way, and dealing damage never scores worse because it changes who is lowest.
 */
export class BoardScorer {
    private readonly references = new Map<Player, IBaseReference>();

    private readonly weights: Readonly<IBoardScoreWeights>;
    private readonly learnedUnitValues: Readonly<Record<string, number>>;
    private readonly bias: IBotBias | null;

    /** Free for all against two rivals or more: each one's share of what the bot has to fear, 1 on average */
    private readonly rivalShares: ReadonlyMap<Player, number> | null;

    /** How much each opponent's base and units count ({@link IBotBias.playerWeights}), 1 on average over those still standing */
    private readonly opponentWeights: ReadonlyMap<Player, number>;

    /**
     * `learnedUnitValues` by internal name, for a spec: default those learned from self-play ({@link LEARNED_UNIT_VALUES}).
     * `bias` leans the score towards a plan; without one it is Hard's own.
     */
    public constructor(
        referenceView: BotBoardView,
        weights: Readonly<Partial<IBoardScoreWeights>> = {},
        learnedUnitValues: Readonly<Record<string, number>> = LEARNED_UNIT_VALUES,
        bias: IBotBias | null = null
    ) {
        this.weights = { ...DEFAULT_BOARD_SCORE_WEIGHTS, ...weights };
        this.learnedUnitValues = learnedUnitValues;
        this.bias = bias;
        const view = referenceView;
        this.opponentWeights = this.weighOpponents(view);
        this.rivalShares = this.shareAmongRivals(view);
        for (const player of view.game.getPlayers()) {
            const standing = view.hasStandingBase(player);
            const friendly = view.me.isFriendlyTo(player);
            this.references.set(player, {
                hp: view.baseHp(player),
                standing,
                weight: friendly ? this.ownBaseWeight(player, view) : this.opponentBaseWeight(player, view),
                defeatValue: friendly || !standing ? 0 : eliminationValue(player, view),
            });
        }
    }

    /** How good `view`'s board is for the bot, against the reference board */
    public score(view: BotBoardView): IBoardScore {
        const parts = {
            outcome: this.outcome(view),
            bases: this.bases(view),
            units: this.units(view),
            potential: this.potential(view),
            counters: this.counters(view),
            threats: this.threats(view),
        };
        return { total: Object.values(parts).reduce((sum, part) => sum + part, 0), ...parts };
    }

    /**
     * What a point of damage to an opponent's base is worth. Free for all, the rival's share of
     * {@link IBoardScoreWeights.rivalBaseDamage} for every rival. Otherwise, once the end is near, Normal's weights (who is ahead, whose
     * base is lowest) decide who to hit; until then a point of base damage is a point: Normal's weights rank one base
     * against another, and early on they would rate base damage above defeating units, which matters more then.
     */
    private opponentBaseWeight(player: Player, view: BotBoardView): number {
        if (!view.hasStandingBase(player)) {
            return 0;
        }
        if (this.rivalShares && this.weights.rivalBaseDamage > 0) {
            return this.weights.rivalBaseDamage * (this.rivalShares.get(player) ?? 0);
        }
        return (view.nearEnd ? baseDamageWeight(player, view) : 1) * this.opponentWeight(player);
    }

    private opponentWeight(player: Player): number {
        return this.opponentWeights.get(player) ?? 1;
    }

    /** What an opponent's units count for: their share of the rivalry, as far as {@link IBoardScoreWeights.rivalUnitFocus} goes */
    private opponentUnitWeight(player: Player): number {
        // the shares hold the bias's weights already
        const focus = this.rivalShares ? this.weights.rivalUnitFocus : 0;
        return (1 - focus) * this.opponentWeight(player) + focus * (this.rivalShares?.get(player) ?? 0);
    }

    /** The bias's weights for the opponents still standing, scaled to 1 on average, so they only move weight between them */
    private weighOpponents(view: BotBoardView): Map<Player, number> {
        const standing = this.bias ? view.opponents.filter((opponent) => view.hasStandingBase(opponent)) : [];
        const weights = standing.map((opponent) => Math.max(0, this.bias.playerWeights.get(opponent.id) ?? 1));
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        return new Map(total > 0 ? standing.map((opponent, index) => [opponent, (weights[index] / total) * standing.length]) : []);
    }

    /**
     * Free for all with two rivals or more: each rival's share of the worth of base damage, by how likely they are to
     * finish with the most HP of them, which is who the bot has to beat. The shares add up to the number of rivals, so
     * that a share is 1 when they all stand alike. Null in 2v2 and against a single opponent.
     */
    private shareAmongRivals(view: BotBoardView): Map<Player, number> | null {
        const rivals = view.opponents.filter((opponent) => view.hasStandingBase(opponent));
        if (view.isTeamGame || rivals.length < 2) {
            return null;
        }
        const focus = Math.max(0.1, view.nearEnd ? this.weights.rivalFocus / 3 : this.weights.rivalFocus);
        const leader = view.highestBaseHp(rivals);
        const odds = rivals.map((rival) => Math.exp((view.baseHp(rival) - leader) / focus) * this.opponentWeight(rival));
        const total = odds.reduce((sum, value) => sum + value, 0);
        if (total === 0) {
            return null;
        }
        return new Map(rivals.map((rival, index) => [rival, (odds[index] / total) * rivals.length]));
    }

    /** The bot's side's bases: once the end is near, in 2v2 the lower standing one weighs more, as for the enemy bases */
    private ownBaseWeight(player: Player, view: BotBoardView): number {
        if (!view.hasStandingBase(player)) {
            return 0;
        }
        if (view.nearEnd && view.isTeamGame && view.baseHp(player) <= view.lowestStandingBaseHp(view.me.team)) {
            return this.weights.ownBaseHp * 1.5;
        }
        return this.weights.ownBaseHp;
    }

    private outcome(view: BotBoardView): number {
        const winners = view.game.winnerNames;
        if (winners.length === 0) {
            return 0;
        }
        const ourWinners = view.me.team.filter((player) => winners.includes(player.name));
        if (ourWinners.length === 0) {
            return -this.weights.gameOver;
        }
        // a free-for-all draw shares the win; a 2v2 team wins together
        const sharedWithOpponents = winners.length > ourWinners.length;
        return sharedWithOpponents ? this.weights.gameOver / 2 : this.weights.gameOver;
    }

    private bases(view: BotBoardView): number {
        let score = 0;
        for (const [player, reference] of this.references) {
            if (!reference.standing) {
                continue;
            }
            const hp = view.baseHp(player);
            const defeated = !view.hasStandingBase(player);
            if (view.me.isFriendlyTo(player)) {
                score += (hp - reference.hp) * reference.weight;
                if (defeated) {
                    score -= this.weights.ownBaseDefeated;
                }
            } else {
                score += (reference.hp - hp) * reference.weight;
                if (defeated) {
                    score += reference.defeatValue;
                }
            }
        }
        return score;
    }

    private units(view: BotBoardView): number {
        let score = 0;
        for (const player of view.game.getPlayers()) {
            const friendly = view.me.isFriendlyTo(player);
            const sign = friendly ? 1 : -1;
            const weight = friendly ? 1 : this.opponentUnitWeight(player);
            for (const unit of view.unitsOf(player)) {
                score += sign * weight * (unitValue(unit) + (this.learnedUnitValues[unit.internalName] ?? 0) * this.weights.learnedUnitValue +
                  (this.weights.cardThreat === 0 ? 0 : threatPoints(unit) * this.weights.cardThreat));
                score += sign * (this.bias?.unitBonuses.get(unit.uuid) ?? 0);
                for (const upgrade of unit.upgrades) {
                    if (!upgrade.isTokenUpgrade()) {
                        score += (view.isFriendly(upgrade) ? 1 : -1) * this.weights.upgrade;
                    }
                }
            }
            if (!friendly) {
                score -= this.leadersInReserve(player, view) * weight;
            }
        }
        return score;
    }

    /** An opponent's leaders that can still deploy and that they have the resources for, as a share of their value as units */
    private leadersInReserve(player: Player, view: BotBoardView): number {
        if (this.weights.leaderInReserve === 0 || player.isEliminated) {
            return 0;
        }
        return player.getAllDeckLeaders()
            .filter((leader) => leader.isDeployableLeader() && leader.canStillDeploy && player.resources.length >= view.costOf(leader))
            .reduce((total, leader) => total + this.weights.leaderInReserve * leaderUnitValue(leader as IDeployableLeaderCard), 0);
    }

    private potential(view: BotBoardView): number {
        let score = view.me.hand.length * this.weights.handCard + view.me.creditTokenCount * this.weights.creditToken;
        if (this.weights.cardKeep !== 0) {
            score += view.me.hand.reduce((total, card) => total + keepPoints(card), 0) * this.weights.cardKeep;
        }
        for (const player of view.me.team) {
            if (player !== view.me) {
                score += player.hand.length * this.weights.otherHandCard;
            }
            if (!this.canStillAct(player, view)) {
                continue;
            }
            score += view.unitsOf(player)
                .filter((unit) => !unit.exhausted)
                .reduce((total, unit) => total + attackPower(unit), 0) * this.weights.readyAttack;
            if (player === view.me) {
                score += player.readyResourceCount * this.weights.readyResource;
            }
        }
        for (const opponent of view.opponents) {
            score -= opponent.hand.length * this.weights.otherHandCard;
        }
        return score;
    }

    /**
     * The player can still act this phase: the action phase goes on, and they haven't passed or been eliminated. (As the
     * phase ends, when the Hard bot scores an action that ended it, nobody is active and the passes are already cleared.)
     */
    private canStillAct(player: Player, view: BotBoardView): boolean {
        const game = view.game;
        return game.currentPhase === PhaseName.Action && game.actionPhaseActivePlayer != null && !player.passedActionPhase && !player.isEliminated;
    }

    private counters(view: BotBoardView): number {
        const holder = view.game.initiativePlayer;
        if (holder == null) {
            return 0;
        }
        return view.me.isFriendlyTo(holder) ? this.weights.initiative : 0;
    }

    /**
     * What claiming a counter after one more action is worth, on top of the board as it is (`now`), from what claiming each of
     * those open now would lead to: the second best, as someone else may take the best first. 0 when there is no second,
     * or when claiming costs more than it brings (an army that could still attack).
     */
    public laterClaim(claims: readonly number[], now: number): number {
        const second = [...claims].sort((a, b) => b - a)[1] ?? now;
        return this.weights.laterClaim * Math.max(0, second - now);
    }

    /**
     * An opponent who hasn't passed can still attack with each ready unit this phase. Free for all, each attack goes to
     * one of their opponents, so the bot's share is one in so many.
     */
    private threats(view: BotBoardView): number {
        let score = 0;
        for (const opponent of view.opponents) {
            if (!this.canStillAct(opponent, view)) {
                continue;
            }
            const targets = opponent.opponents;
            const ourShare = targets.filter((target) => view.me.isFriendlyTo(target)).length / Math.max(1, targets.length);
            const readyPower = view.unitsOf(opponent)
                .filter((unit) => !unit.exhausted)
                .reduce((total, unit) => total + attackPower(unit), 0);
            score -= readyPower * ourShare * this.weights.threat;
        }
        return score;
    }
}
