import type { Game } from '../core/Game';
import type { Player } from '../core/Player';
import type { Card } from '../core/card/Card';
import type { IUnitCard } from '../core/card/propertyMixins/UnitProperties';
import { KeywordName, PhaseName, ZoneName } from '../core/Constants';

/** Below this much base HP a player is close to being eliminated, which starts the end of a Twin Suns game (CR 12.7.1) */
export const LOW_BASE_HP = 6;

/** The round being played, or the one about to begin: between two action phases, the next */
export function roundAtHand({ roundNumber, currentPhase }: Game): number {
    return currentPhase === PhaseName.Regroup ? roundNumber + 1 : Math.max(1, roundNumber);
}

/** Whether a player is choosing their next action: no action is being played out */
export function isActionWindowOpen(game: Game): boolean {
    return game.currentActionWindow != null && game.getCurrentOpenPrompt() === game.currentActionWindow;
}

/**
 * What a bot may know about the game (roadmap Track B): everything a player sees on the table, plus its own hand and
 * the cards its prompt shows it. Strategies read the game only through this, so they never see hidden information:
 * no opponent's hand, no deck order, no face-down resources.
 */
export class BotBoardView {
    public readonly game: Game;
    public readonly me: Player;

    public constructor(game: Game, me: Player) {
        this.game = game;
        this.me = me;
    }

    /** The players still in the game, the bot included */
    public get activePlayers(): Player[] {
        return this.game.getPlayers().filter((player) => !player.isEliminated);
    }

    /** The bot's opponents still in the game: in 2v2 Twin Suns, the other team, whether or not their bases stand */
    public get opponents(): Player[] {
        return this.me.opponents;
    }

    /**
     * Whether this is a 2v2 Twin Suns game (RULES.md "2v2 Twin Suns"): the teammate's cards in play are on the bot's side,
     * a defeated base leaves its player in the game, and a team is out once both its bases are defeated (T9, T10)
     */
    public get isTeamGame(): boolean {
        return this.game.isTeamGame;
    }

    /** Whether a card is on the bot's side: its own, or in 2v2 one its teammate has in play (RULES.md T4) */
    public isFriendly(card: Card): boolean {
        return this.me.isFriendlyCard(card);
    }

    /** Whether a player's base can still be attacked and damaged: in 2v2 a defeated base can't (RULES.md T9) */
    public hasStandingBase(player: Player): boolean {
        return !player.isEliminated && !player.baseDefeated;
    }

    /**
     * Whether someone has been eliminated, so the game ends when this phase ends (CR 12.7.1). Never in 2v2, where the
     * game ends at once when a team's second base falls (RULES.md T10).
     */
    public get gameEndsThisPhase(): boolean {
        return !this.isTeamGame && this.game.getPlayers().some((player) => player.isEliminated);
    }

    /** Whether the end of the game is close: it ends this phase, or some base still standing is nearly destroyed */
    public get nearEnd(): boolean {
        return this.gameEndsThisPhase ||
          this.activePlayers.some((player) => this.hasStandingBase(player) && this.baseHp(player) <= LOW_BASE_HP);
    }

    /** A player's base HP left: 0 once it is defeated */
    public baseHp(player: Player): number {
        return player.baseDefeated ? 0 : player.base.remainingHp;
    }

    /** The highest base HP among the given players (or -Infinity for none) */
    public highestBaseHp(players: Player[]): number {
        return Math.max(...players.map((player) => this.baseHp(player)));
    }

    /**
     * Whether the bot has the lowest base of the players still in the game (ties count). In 2v2, whether its team has the
     * standing base closest to falling: its own or its teammate's.
     */
    public get amLowest(): boolean {
        if (this.isTeamGame) {
            return this.lowestStandingBaseHp(this.me.team) <= this.lowestStandingBaseHp(this.opponents);
        }
        return this.baseHp(this.me) <= Math.min(...this.opponents.map((player) => this.baseHp(player)));
    }

    /** The lowest base HP among the given players' bases still standing (or Infinity for none) */
    public lowestStandingBaseHp(players: Player[]): number {
        return Math.min(...players.filter((player) => this.hasStandingBase(player)).map((player) => this.baseHp(player)));
    }

    /** The units a player has in play, in both arenas */
    public unitsOf(player: Player): IUnitCard[] {
        return player.getArenaUnits();
    }

    public enemyUnits(): IUnitCard[] {
        return this.opponents.flatMap((player) => this.unitsOf(player));
    }

    /** How much damage a player's ready units could deal in one round of attacks: what they threaten */
    public readyPower(player: Player): number {
        return this.unitsOf(player)
            .filter((unit) => !unit.exhausted)
            .reduce((total, unit) => total + Math.max(0, unit.getPower()), 0);
    }

    /**
     * Who is winning, as the bot sees it: the opponent with the most base HP, the strongest board breaking ties. In Twin
     * Suns the most base HP at the end wins (CR 12.7.1), so that is who the others go after.
     */
    public get leadingOpponent(): Player | null {
        let leader: Player | null = null;
        let leaderScore = Number.NEGATIVE_INFINITY;
        for (const opponent of this.opponents) {
            const score = this.baseHp(opponent) * 10 + this.unitsOf(opponent).reduce((total, unit) => total + Math.max(0, unit.getPower()), 0);
            if (score > leaderScore) {
                leader = opponent;
                leaderScore = score;
            }
        }
        return leader;
    }

    /** The player with this name, for prompts whose buttons name players */
    public playerNamed(name: string): Player | null {
        return this.game.getPlayers().find((player) => player.name === name) ?? null;
    }

    /**
     * A card the bot can see: one its prompt offers or shows it, one of its own cards, or any card on the table. Never
     * an opponent's hand or deck unless the prompt shows that card.
     */
    public visibleCard(uuid: string): Card | null {
        const offered = this.me.promptState.selectableCards.find((card) => card.uuid === uuid) ??
          this.me.promptState.selectedCards?.find((card) => card.uuid === uuid);
        if (offered) {
            return offered;
        }

        // in play (arenas, and the base zone with the base and leaders) or in a discard pile, which is public
        const onTable = this.game.getPlayers()
            .flatMap((player) => [...player.getInPlayCards(), ...player.discard])
            .find((card) => card.uuid === uuid);
        if (onTable) {
            return onTable;
        }

        const own = [...this.me.hand, ...this.me.resources].find((card) => card.uuid === uuid);
        if (own) {
            return own;
        }

        // a card displayed to the bot by its prompt (e.g. a search of its deck, or a revealed hand)
        const displayed = (this.me.currentPrompt().displayCards ?? []).some((displayCard) => displayCard.cardUuid === uuid);
        return displayed ? this.game.findAnyCardInAnyList(uuid) ?? null : null;
    }

    /** What the bot would pay for a card: its cost plus 2 for each aspect it lacks (CR aspect penalty) */
    public effectiveCost(card: Card): number {
        const cost = this.costOf(card);
        if (!card.aspects) {
            return cost;
        }
        return cost + 2 * this.me.getPenaltyAspects(card.aspects).length;
    }

    public costOf(card: Card): number {
        const cost = (card as Card & { cost?: number }).cost;
        return typeof cost === 'number' ? cost : 0;
    }

    public isInArena(card: Card): boolean {
        return card.zoneName === ZoneName.GroundArena || card.zoneName === ZoneName.SpaceArena;
    }

    /**
     * The targets a unit could attack, as far as the bot can tell before it declares the attack: enemy units in its arena
     * and opponents' bases, keeping to Sentinels where an opponent has one (CR 11.4.4: Sentinel protects only its own
     * controller). The real list comes with the attack prompt; this is for weighing an attack before making it.
     */
    public likelyAttackTargets(attacker: IUnitCard): Card[] {
        const ignoresSentinel = attacker.hasSomeKeyword(KeywordName.Saboteur);
        const targets: Card[] = [];
        for (const opponent of this.opponents) {
            const units = this.unitsOf(opponent).filter((unit) => unit.zoneName === attacker.zoneName);
            const sentinels = units.filter((unit) => unit.hasSomeKeyword(KeywordName.Sentinel));
            if (sentinels.length > 0 && !ignoresSentinel) {
                targets.push(...sentinels);
            } else {
                targets.push(...units);
                if (this.hasStandingBase(opponent)) {
                    targets.push(opponent.base);
                }
            }
        }
        return targets;
    }
}
