import type { IRandomness } from '../game/core/Randomness';
import type { ColorAspect } from './Boosters';
import { colorAspects } from './Boosters';
import { rateCard } from './CardRating';
import { missingAspects } from './LimitedDeckBuilder';
import type { ILimitedCard } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';

/** How many cards a bot has when it settles on its second colour: enough to have seen what it is being passed */
export const cardsBeforeSecondColor = 5;

/** What an aspect the deck will not have takes off a card's worth */
const penaltyPoints = 2.4;

/** The same before the second colour is chosen, for a card that could still end up in it */
const openColorPenaltyPoints = 0.8;

/** What a card gains for being on the side (the leader's aspects, or the second colour) the bot has fewer cards of */
const balancePoints = 0.5;

/** A deck of 30 plays about this many events and upgrades */
const nonUnitsWanted = 9;

/** How far apart two bots may rate the same card */
const tasteRange = 0.6;

/**
 * How a bot drafts: it takes a leader first, then aims for about half its cards in that leader's aspects and the rest in
 * one other colour, which its base will have. The second colour is drawn at random, but likelier to be one it has been
 * passed good cards in, so that the bots at a table spread over the colours.
 */
export class DraftBot {
    private secondColor: ColorAspect | null = null;

    /** How good the cards passed to it have been, by colour */
    private readonly seen = new Map<ColorAspect, number>(colorAspects.map((color) => [color, 0]));

    public constructor(private readonly randomness: IRandomness) {}

    /** The colour of the base it is drafting for, once it has settled on one */
    public get baseColor(): ColorAspect | null {
        return this.secondColor;
    }

    public pickLeader<TCard extends ILimitedCard>(pack: readonly TCard[]): TCard {
        return this.best(pack, (leader) => rateCard(leader) + this.randomness.next());
    }

    /** The card it takes from `pack`, given the leaders and cards it has: the first leader is the one it drafts for */
    public pickCard<TCard extends ILimitedCard>(pack: readonly TCard[], leaders: readonly ILimitedCard[], cards: readonly ILimitedCard[]): TCard {
        const leader = leaders[0];
        this.noteColors(pack);
        if (!this.secondColor && cards.length >= cardsBeforeSecondColor) {
            this.secondColor = this.chooseSecondColor(leader);
        }

        const forLeader = cards.filter((card) => DraftBot.isForLeader(card, leader)).length;
        const forSecondColor = cards.filter((card) => this.isForSecondColor(card, leader)).length;
        const nonUnits = cards.filter((card) => card.type !== LimitedCardType.Unit).length;

        return this.best(pack, (card) => {
            let worth = rateCard(card) + tasteRange * this.randomness.next() - this.aspectPenalty(card, leader);
            if (forLeader <= forSecondColor ? DraftBot.isForLeader(card, leader) : this.isForSecondColor(card, leader)) {
                worth += balancePoints;
            }
            if (card.type === LimitedCardType.Base) {
                // any deck has a base already
                worth -= 1.5;
            } else if (card.type !== LimitedCardType.Unit && nonUnits >= nonUnitsWanted) {
                worth -= 1.5;
            }
            return worth;
        });
    }

    private static isForLeader(card: ILimitedCard, leader: ILimitedCard): boolean {
        return card.aspects.length > 0 && missingAspects(card, leader.aspects) === 0;
    }

    private isForSecondColor(card: ILimitedCard, leader: ILimitedCard): boolean {
        return this.secondColor != null && card.aspects.includes(this.secondColor) && this.aspectPenalty(card, leader) === 0;
    }

    private aspectPenalty(card: ILimitedCard, leader: ILimitedCard): number {
        if (this.secondColor) {
            return penaltyPoints * missingAspects(card, [...leader.aspects, this.secondColor]);
        }
        const missing = missingAspects(card, leader.aspects);
        const couldBeSecondColor = colorAspects.some((color) => missingAspects(card, [...leader.aspects, color]) < missing);
        return couldBeSecondColor ? openColorPenaltyPoints + penaltyPoints * (missing - 1) : penaltyPoints * missing;
    }

    /** Notes how good the cards are in each colour, for its choice of a second one */
    public noteColors(pack: readonly ILimitedCard[]): void {
        for (const card of pack) {
            for (const color of colorAspects.filter((aspect) => card.aspects.includes(aspect))) {
                this.seen.set(color, this.seen.get(color) + Math.max(0, rateCard(card)));
            }
        }
    }

    private chooseSecondColor(leader: ILimitedCard): ColorAspect {
        const colors = colorAspects.filter((color) => !leader.aspects.includes(color));
        // squared, so that a clearly better colour is clearly likelier
        const weights = colors.map((color) => (this.seen.get(color) + 0.5) ** 2);
        let roll = this.randomness.next() * weights.reduce((sum, weight) => sum + weight, 0);
        for (let index = 0; index < colors.length - 1; index++) {
            roll -= weights[index];
            if (roll < 0) {
                return colors[index];
            }
        }
        return colors[colors.length - 1];
    }

    private best<TCard extends ILimitedCard>(pack: readonly TCard[], worthOf: (card: TCard) => number): TCard {
        let best = pack[0];
        let bestWorth = -Infinity;
        for (const card of pack) {
            const worth = worthOf(card);
            if (worth > bestWorth) {
                best = card;
                bestWorth = worth;
            }
        }
        return best;
    }
}
