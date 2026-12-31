import { userOrLobbyNameContainsProfanity } from '../../../server/utils/profanityFilter/ProfanityFilter';

describe('The filter for nicknames and lobby names', function () {
    const refusedOf = (names: readonly string[]) => names.filter((name) => userOrLobbyNameContainsProfanity(name));

    it('lets ordinary names through, however they are written', function () {
        const names = [
            'Ana', 'Anna', 'Annabelle', 'Annalise', 'Anais', 'Hannah', 'Joanna', 'Johanna', 'Susanna', 'Savannah', 'Brianna', 'Arianna', 'Deanna',
            'Diana', 'Dana', 'Lana', 'Alana', 'Svetlana', 'Ivana', 'Adriana', 'Juliana', 'Kiana', 'Anastasia', 'Fatima', 'Ruben', 'Kane',
            'Jack', 'Jacob', 'Zachary', 'Rachel', 'Grace', 'Isaac', 'Tracy', 'Mark', 'Clark', 'Harshit', 'Dickinson',
        ];
        expect(refusedOf(names)).toEqual([]);
        expect(refusedOf(names.map((name) => name.toUpperCase()))).toEqual([]);
        expect(refusedOf(names.map((name) => name.toLowerCase()))).toEqual([]);
        expect(refusedOf(names.map((name) => `${name}_99`))).toEqual([]);
        expect(refusedOf(names.map((name) => `${name}'s game`))).toEqual([]);
    });

    it('lets ordinary words and Star Wars names through', function () {
        expect(refusedOf([
            'banana', 'Canada', 'manager', 'feature', 'father', 'titles', 'JACKPOT',
            'Anakin Skywalker', 'Leia Organa', 'Kanan Jarrus', 'Maz Kanata', 'Darth Tyranus', 'Benthic Two Tubes',
        ])).toEqual([]);
    });

    it('still refuses profanity, also in pieces, in leet speak, and with a capital I for an l', function () {
        const names = ['asshole', 'BigAsshole', 'assh0le', 'asshoIe', 'a_s_s_h_o_l_e', 'anal', 'AnaI', 'dick', 'shit', 'sh1t', 'bullshit', 'blowjob', 'dildo', 'skinhead'];
        expect(refusedOf(names)).toEqual(names);
    });

    it('refuses a hate group with a short name only where it is a word of its own', function () {
        expect(refusedOf(['AC', 'the AC', 'PEACOCK', 'BACK'])).toEqual(['AC', 'the AC']);
    });
});
