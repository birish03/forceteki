import type { IDeed, IUnitRecord } from '../../../server/game/bots/Deeds';
import { DeedKind, GiftKind } from '../../../server/game/bots/Deeds';
import type { IDealTerm } from '../../../server/game/bots/llm/Deals';
import { DealTermKind, describeTerm, isContradiction, isSameTerm, judgeDeal, TermState } from '../../../server/game/bots/llm/Deals';

// Track L (LLM bots), L4: whether a deal is kept, judged from what the players do
describe('A bot\'s deal', function () {
    const rey: IUnitRecord = { uuid: 'rey', title: 'Rey', controllerId: 'alice', value: 9 };
    const maul: IUnitRecord = { uuid: 'maul', title: 'Maul', controllerId: 'ben', value: 18 };

    const term = (by: string, kind: DealTermKind, about: Partial<IDealTerm> & { player: string }): IDealTerm => ({ by, kind, afterGift: false, lastRound: 3, ...about });
    const deed = (by: string, kind: DeedKind, to: string, rest: Partial<IDeed> = {}): IDeed => ({ eventId: 1, roundNumber: 3, actionNumber: 1, by, kind, to, ...rest });

    const inRound3 = { lastRoundOver: 2, hadChance: () => false, underWay: null as number | null };
    const afterRound3 = { lastRoundOver: 3, hadChance: () => false, underWay: null as number | null };
    const statesOf = (terms: IDealTerm[], deeds: IDeed[], moment = inRound3) => judgeDeal(terms, deeds, moment).terms.map(({ state }) => state);

    describe('to leave someone alone', function () {
        const truce = [
            term('bot', DealTermKind.NoAttack, { player: 'alice' }),
            term('alice', DealTermKind.NoAttack, { player: 'bot' }),
        ];

        it('holds whatever either does to others, and is kept once its time is over', function () {
            const deeds = [deed('bot', DeedKind.Attack, 'ben'), deed('alice', DeedKind.Remove, 'ben', { unit: maul }), deed('ben', DeedKind.Attack, 'bot')];
            expect(statesOf(truce, deeds)).toEqual([TermState.Open, TermState.Open]);
            expect(judgeDeal(truce, deeds, inRound3).isOver).toBeFalse();
            expect(statesOf(truce, deeds, afterRound3)).toEqual([TermState.Kept, TermState.Kept]);
            expect(judgeDeal(truce, deeds, afterRound3)).toEqual(jasmine.objectContaining({ isOver: true, breach: null }));
        });

        for (const [how, breach] of [
            ['an attack', deed('alice', DeedKind.Attack, 'bot')],
            ['a card that removes a unit', deed('alice', DeedKind.Remove, 'bot', { unit: maul, inOwnAction: true })],
        ] as const) {
            it(`is broken by ${how}, and then the other owes nothing more`, function () {
                const standing = judgeDeal(truce, [breach, deed('bot', DeedKind.Attack, 'alice')], inRound3);
                expect(standing.terms.map(({ state }) => state)).toEqual([TermState.Lapsed, TermState.Broken]);
                expect(standing.breach).toEqual({ by: 'alice', term: truce[1], deed: breach });
                expect(standing.isOver).toBeTrue();
            });
        }

        it('is not broken by a card of theirs that goes off in someone else\'s action, nor by what was under way when it was struck', function () {
            expect(statesOf(truce, [deed('alice', DeedKind.Remove, 'bot', { unit: maul, inOwnAction: false })])).toEqual([TermState.Open, TermState.Open]);

            const attacks = [deed('alice', DeedKind.Attack, 'bot', { actionNumber: 7 }), deed('alice', DeedKind.Attack, 'bot', { actionNumber: 10 })];
            expect(statesOf(truce, attacks.slice(0, 1), { ...inRound3, underWay: 7 })).toEqual([TermState.Open, TermState.Open]);
            expect(statesOf(truce, attacks, { ...inRound3, underWay: 7 })).toEqual([TermState.Lapsed, TermState.Broken]);
        });

        it('is not broken by what happens after its last round', function () {
            expect(statesOf(truce, [deed('bot', DeedKind.Attack, 'alice', { roundNumber: 4 })], { ...afterRound3, lastRoundOver: 4 })).toEqual([TermState.Kept, TermState.Kept]);
        });

        it('about one unit covers that unit alone, and is over once someone else has removed it', function () {
            const spareRey = [term('bot', DealTermKind.NoAttack, { player: 'alice', unit: rey })];
            expect(statesOf(spareRey, [deed('bot', DeedKind.Attack, 'alice')])).toEqual([TermState.Open]);
            expect(statesOf(spareRey, [deed('bot', DeedKind.Attack, 'alice', { unit: rey })])).toEqual([TermState.Broken]);
            expect(statesOf(spareRey, [deed('ben', DeedKind.Remove, 'alice', { unit: rey })])).toEqual([TermState.Kept]);
        });
    });

    it('about a token covers all its player has of that name, which nobody tells apart', function () {
        const droid = (uuid: string, controllerId = 'alice'): IUnitRecord => ({ uuid, title: 'Battle Droid', controllerId, value: 2, isToken: true });
        const spareDroid = term('bot', DealTermKind.NoAttack, { player: 'alice', unit: droid('droid-1') });

        expect(statesOf([spareDroid], [deed('bot', DeedKind.Attack, 'alice', { unit: droid('droid-2') })])).toEqual([TermState.Broken]);
        expect(statesOf([spareDroid], [deed('bot', DeedKind.Attack, 'ben', { unit: droid('droid-3', 'ben') })])).toEqual([TermState.Open]);
        expect(statesOf([spareDroid], [deed('ben', DeedKind.Remove, 'alice', { unit: droid('droid-1') })])).toEqual([TermState.Open]);
        expect(isSameTerm(spareDroid, { ...spareDroid, unit: droid('droid-2') })).toBeTrue();
        expect(describeTerm(spareDroid, { player: (id) => id })).toBe('bot won\'t attack alice\'s Battle Droids');
    });

    describe('to go after someone', function () {
        const attackBen = [term('bot', DealTermKind.Attack, { player: 'ben' })];
        const killMaul = [term('bot', DealTermKind.Defeat, { player: 'ben', unit: maul })];
        const hadChance = { lastRoundOver: 3, hadChance: () => true, underWay: null as number | null };

        it('is kept by the attack, or for a unit to kill, by its end', function () {
            expect(statesOf(attackBen, [deed('bot', DeedKind.Attack, 'ben')])).toEqual([TermState.Kept]);
            expect(statesOf(killMaul, [deed('bot', DeedKind.Attack, 'ben', { unit: maul })])).toEqual([TermState.Open]);
            expect(statesOf(killMaul, [deed('bot', DeedKind.Remove, 'ben', { unit: maul })])).toEqual([TermState.Kept]);
        });

        it('is broken when its time runs out on someone who had the chance, and nobody\'s fault without one', function () {
            expect(judgeDeal(attackBen, [], hadChance).breach).toEqual({ by: 'bot', term: attackBen[0], deed: null });
            expect(judgeDeal(attackBen, [], afterRound3)).toEqual(jasmine.objectContaining({ breach: null, isOver: true }));
        });

        it('is kept by an honest try at the kill', function () {
            expect(statesOf(killMaul, [deed('bot', DeedKind.Attack, 'ben', { unit: maul })], hadChance)).toEqual([TermState.Kept]);
        });

        it('lapses when someone else gets there first', function () {
            expect(statesOf(killMaul, [deed('alice', DeedKind.Remove, 'ben', { unit: maul })], hadChance)).toEqual([TermState.Lapsed]);
        });
    });

    /** "If I use my card to give you a shield, will you kill that unit?" */
    describe('that waits for a gift', function () {
        const shieldForKill = [
            term('alice', DealTermKind.Give, { player: 'bot', gift: GiftKind.Shield }),
            term('bot', DealTermKind.Defeat, { player: 'ben', unit: maul, afterGift: true }),
        ];
        const shield = deed('alice', DeedKind.Gift, 'bot', { gift: GiftKind.Shield });

        it('binds the bot to nothing until the gift has come', function () {
            expect(statesOf(shieldForKill, [])).toEqual([TermState.Open, TermState.Waiting]);
            expect(statesOf(shieldForKill, [shield])).toEqual([TermState.Kept, TermState.Open]);
            expect(statesOf(shieldForKill, [{ ...shield, gift: GiftKind.Credit }])).toEqual([TermState.Open, TermState.Waiting]);
            expect(statesOf(shieldForKill, [shield, deed('bot', DeedKind.Remove, 'ben', { unit: maul })])).toEqual([TermState.Kept, TermState.Kept]);
        });

        it('comes to nothing, with nobody to blame, when the gift never comes', function () {
            const standing = judgeDeal(shieldForKill, [], { lastRoundOver: 3, hadChance: () => true, underWay: null });
            expect(standing.terms.map(({ state }) => state)).toEqual([TermState.Lapsed, TermState.Lapsed]);
            expect(standing.breach).toBeNull();
        });
    });

    it('paid for and never paid is broken by the one who promised to pay', function () {
        const creditForPeace = [
            term('alice', DealTermKind.Give, { player: 'bot', gift: GiftKind.Credit }),
            term('bot', DealTermKind.NoAttack, { player: 'alice', unit: rey }),
        ];
        expect(judgeDeal(creditForPeace, [], afterRound3).breach).toEqual({ by: 'alice', term: creditForPeace[0], deed: null });
        expect(judgeDeal(creditForPeace, [deed('alice', DeedKind.Gift, 'bot', { gift: GiftKind.Credit })], afterRound3).breach).toBeNull();
    });

    /** "I'll give you a Shield if you attack Ben" */
    it('to reward an attack is owed once the attack has come, and for a round after it', function () {
        const shieldForAttack = [
            term('alice', DealTermKind.Give, { player: 'bot', gift: GiftKind.Shield, lastRound: 4 }),
            term('bot', DealTermKind.Attack, { player: 'ben' }),
        ];
        const attack = deed('bot', DeedKind.Attack, 'ben');
        const afterRound4 = { ...afterRound3, lastRoundOver: 4 };

        // the bot had nothing to attack with: neither owes the other anything
        expect(judgeDeal(shieldForAttack, [], afterRound3)).toEqual(jasmine.objectContaining({ breach: null, isOver: true }));
        expect(judgeDeal(shieldForAttack, [], { ...afterRound3, hadChance: () => true }).breach?.by).toBe('bot');

        expect(statesOf(shieldForAttack, [attack], afterRound3)).toEqual([TermState.Open, TermState.Kept]);
        expect(judgeDeal(shieldForAttack, [attack], afterRound4).breach?.by).toBe('alice');
        expect(judgeDeal(shieldForAttack, [attack, deed('alice', DeedKind.Gift, 'bot', { gift: GiftKind.Shield, roundNumber: 4 })], afterRound4).breach).toBeNull();
    });

    it('to choose a player is settled by the first effect that chooses one', function () {
        const chooseAlice = [term('bot', DealTermKind.ChoosePlayer, { player: 'alice' })];
        expect(statesOf(chooseAlice, [deed('bot', DeedKind.Choice, 'bot', { chosen: ['bot', 'alice'] })])).toEqual([TermState.Kept]);
        expect(statesOf(chooseAlice, [deed('bot', DeedKind.Choice, 'ben', { chosen: ['ben'] })])).toEqual([TermState.Broken]);
        expect(statesOf(chooseAlice, [], afterRound3)).toEqual([TermState.Lapsed]);
    });

    it('contradicts another when both can\'t be kept', function () {
        const spareAlice = term('bot', DealTermKind.NoAttack, { player: 'alice' });
        const spareRey = term('bot', DealTermKind.NoAttack, { player: 'alice', unit: rey });
        const hitAlice = term('bot', DealTermKind.Attack, { player: 'alice' });
        const killRey = term('bot', DealTermKind.Defeat, { player: 'alice', unit: rey });

        expect(isContradiction(spareAlice, hitAlice)).toBeTrue();
        expect(isContradiction(killRey, spareAlice)).toBeTrue();
        expect(isContradiction(spareRey, killRey)).toBeTrue();
        // there is more of Alice's to hit than Rey
        expect(isContradiction(spareRey, hitAlice)).toBeFalse();
        expect(isContradiction(spareAlice, { ...hitAlice, by: 'ben' })).toBeFalse();
        expect(isContradiction(spareAlice, term('bot', DealTermKind.Attack, { player: 'ben' }))).toBeFalse();
    });

    it('reads as a sentence', function () {
        const names = { player: (id: string) => ({ alice: 'Alice', ben: 'Ben', bot: 'you' })[id] };
        expect(describeTerm(term('bot', DealTermKind.NoAttack, { player: 'alice', unit: rey }), names)).toBe('you won\'t attack Alice\'s Rey');
        expect(describeTerm(term('alice', DealTermKind.Give, { player: 'bot', gift: GiftKind.Shield }), names)).toBe('Alice will give a Shield to you');
        expect(describeTerm(term('bot', DealTermKind.Defeat, { player: 'ben', unit: maul, afterGift: true }), names)).toBe('you will go for the kill on Ben\'s Maul, once the gift has come');
    });
});
