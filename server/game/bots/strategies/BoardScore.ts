import { PhaseName } from '../../core/Constants';
import type { Player } from '../../core/Player';
import type { BotBoardView } from '../BotBoardView';
import { attackPower, baseDamageWeight, eliminationValue, unitValue } from './BotEvaluation';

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

    /** A card in the bot's hand. Only the number counts: the score never looks at what the cards are. */
    handCard: number;

    /** A card in another player's hand: an opponent's counts against the bot, a teammate's for it */
    otherHandCard: number;

    /** A non-token upgrade on a unit, for what it does beyond the power and HP the unit's value already counts */
    upgrade: number;

    /** Having the initiative (the bot's side), for going first in the next round */
    initiative: number;

    /** A point of attack power of an opponent's ready unit, while they haven't passed, that could reach the bot's side */
    threat: number;
}

export const DEFAULT_BOARD_SCORE_WEIGHTS: Readonly<IBoardScoreWeights> = {
    gameOver: 100,
    ownBaseHp: 1,
    ownBaseDefeated: 30,
    readyAttack: 0.5,
    readyResource: 0.3,
    handCard: 2,
    otherHandCard: 1,
    upgrade: 1,
    initiative: 4,
    threat: 1,
};

/** A board score and its parts, each in points, so that a spec or a tuning run can see what moved */
export interface IBoardScore {
    total: number;

    /** The game is over: won or lost */
    outcome: number;

    /** Base damage dealt and taken since the reference board, and bases defeated */
    bases: number;

    /** Units in play on each side, by their value, and their upgrades */
    units: number;

    /** What the bot's side can still do: ready units and resources while they haven't passed, cards in hand */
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

    public constructor(
        referenceView: BotBoardView,
        private readonly weights: Readonly<IBoardScoreWeights> = DEFAULT_BOARD_SCORE_WEIGHTS
    ) {
        const view = referenceView;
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
     * What a point of damage to an opponent's base is worth. Once the end is near, Normal's weights (who is ahead, whose
     * base is lowest) decide who to hit. Until then a point of base damage is a point: Normal's weights rank one base
     * against another, and early on they would rate base damage above defeating units, which matters more then.
     */
    private opponentBaseWeight(player: Player, view: BotBoardView): number {
        if (!view.hasStandingBase(player)) {
            return 0;
        }
        return view.nearEnd ? baseDamageWeight(player, view) : 1;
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
            const sign = view.me.isFriendlyTo(player) ? 1 : -1;
            for (const unit of view.unitsOf(player)) {
                score += sign * unitValue(unit);
                for (const upgrade of unit.upgrades) {
                    if (!upgrade.isTokenUpgrade()) {
                        score += (view.isFriendly(upgrade) ? 1 : -1) * this.weights.upgrade;
                    }
                }
            }
        }
        return score;
    }

    private potential(view: BotBoardView): number {
        let score = view.me.hand.length * this.weights.handCard;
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
