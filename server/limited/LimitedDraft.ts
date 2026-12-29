import type { IRandomness } from '../game/core/Randomness';
import { Contract } from '../game/core/utils/Contract';
import type { IBooster } from './Boosters';
import { DraftBot } from './DraftBot';
import type { ILimitedCard } from './LimitedCards';
import { Rarity } from './SetRarities';

/** Boosters each player opens in a draft */
export const boostersPerDrafter = 3;

export enum DraftStage {

    /** Each player's three leaders go round the table */
    Leaders = 'leaders',

    /** The boosters go round, one after another */
    Cards = 'cards',
    Done = 'done',
}

export interface IDraftSeat {
    leaders: ILimitedCard[];
    cards: ILimitedCard[];
}

interface ISeat extends IDraftSeat {

    /** Null for a person */
    bot: DraftBot | null;
    boosters: IBooster[];

    /** What is in front of them: they pick one and pass the rest */
    pack: ILimitedCard[];
    pick: ILimitedCard | null;
}

/**
 * A draft (Comprehensive Rules, Limited Formats): every player opens three boosters. The leaders go round first, in the
 * open, one pick at a time until each player has three. Then each booster in turn goes round, to the left, the right and
 * the left again, each player taking a card and passing the rest. Common bases are set aside, as anyone may use one.
 *
 * Everyone picks at once, so a pick is kept until the last person has made theirs. Bots pick when the packs are passed.
 */
export class LimitedDraft {
    private readonly seats: ISeat[];
    private _stage = DraftStage.Leaders;

    /** Which booster is going round, from 1; 0 while the leaders are */
    private _round = 0;

    /** Picks made since the draft began: a person's pick names it, so that a click sent twice picks once */
    private _pickNumber = 0;

    /** Picks made from the packs now going round */
    private _picksThisRound = 0;

    /** @param people which seats people have; bots have the rest */
    public constructor(boosters: readonly IBooster[][], people: readonly number[], randomness: IRandomness) {
        this.seats = boosters.map((seatBoosters, seat) => {
            Contract.assertTrue(seatBoosters.length === boostersPerDrafter, `Seat ${seat} has ${seatBoosters.length} boosters, not ${boostersPerDrafter}`);
            return {
                bot: people.includes(seat) ? null : new DraftBot(randomness),
                boosters: seatBoosters,
                leaders: [],
                cards: [],
                pack: seatBoosters.map((booster) => booster.leader),
                pick: null,
            };
        });
        this.passWhenReady();
    }

    public get stage(): DraftStage {
        return this._stage;
    }

    public get round(): number {
        return this._round;
    }

    public get pickNumber(): number {
        return this._pickNumber;
    }

    public get picksThisRound(): number {
        return this._picksThisRound;
    }

    /** Whether the packs are passed to the next seat, or the one before */
    public get passesLeft(): boolean {
        return this._round !== 2;
    }

    public getSeat(seat: number): Readonly<IDraftSeat> {
        return this.seats[seat];
    }

    /** The cards a person may pick from now: none once they have picked */
    public packFor(seat: number): readonly ILimitedCard[] {
        const { pack, pick } = this.seats[seat];
        return pick ? [] : pack;
    }

    /** A person takes a card from the pack in front of them; false if it is not there, or they have picked already */
    public pick(seat: number, cardId: string): boolean {
        const card = this.packFor(seat).find(({ id }) => id === cardId);
        if (!card) {
            return false;
        }
        this.seats[seat].pick = card;
        this.passWhenReady();
        return true;
    }

    /** Passes the packs on for as long as no person has a pick to make: all have picked, or have no cards left */
    private passWhenReady(): void {
        while (this._stage !== DraftStage.Done && this.seats.every(({ bot, pack, pick }) => bot != null || pick != null || pack.length === 0)) {
            this.takePicks();
            if (this.seats.every(({ pack }) => pack.length === 0)) {
                this.openNextBoosters();
            } else {
                this.passPacks();
            }
        }
    }

    private takePicks(): void {
        for (const seat of this.seats) {
            if (seat.pack.length === 0) {
                continue;
            }
            const areLeaders = this._stage === DraftStage.Leaders;
            const pick = seat.pick ?? (areLeaders ? seat.bot.pickLeader(seat.pack) : seat.bot.pickCard(seat.pack, seat.leaders, seat.cards));
            (areLeaders ? seat.leaders : seat.cards).push(pick);
            // a pack may hold two of a card, as its foil: one is taken
            const index = seat.pack.indexOf(pick);
            seat.pack = seat.pack.filter((_, other) => other !== index);
            seat.pick = null;
        }
        this._pickNumber++;
        this._picksThisRound++;
    }

    private passPacks(): void {
        const packs = this.seats.map(({ pack }) => pack);
        const from = this.passesLeft ? -1 : 1;
        this.seats.forEach((seat, index) => {
            seat.pack = packs[(index + from + packs.length) % packs.length];
        });
    }

    private openNextBoosters(): void {
        this._picksThisRound = 0;
        if (this._round === boostersPerDrafter) {
            this._stage = DraftStage.Done;
            return;
        }
        this._stage = DraftStage.Cards;
        this._round++;
        for (const seat of this.seats) {
            const { cards, base } = seat.boosters[this._round - 1];
            seat.pack = base.rarity === Rarity.Common ? [...cards] : [...cards, base];
        }
    }
}
