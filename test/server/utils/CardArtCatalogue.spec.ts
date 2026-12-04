import fs from 'fs';
import os from 'os';
import path from 'path';
import { CardArtCatalogue, CardArtChoice } from '../../../server/utils/cardArt/CardArtCatalogue';
import { watchServerLog } from '../../helpers/server/ServerLog';

/**
 * The catalogue of alternate card arts the self-hosted server has images of, and which art a card shows for a player's
 * choice (the Twin Suns fork's alt arts, roadmap Phase 6b.2, step 3).
 */
describe('Card art catalogue', function() {
    const catalogueJson = {
        imageRoot: '/card-art/v1',
        generatedAt: '2026-12-04T00:00:00.000Z',
        cards: {
            // a leader: Hyperspace and Showcase
            1000: [
                { id: '1001', family: 'hyperspace', variantType: 'Hyperspace' },
                { id: '1002', family: 'showcase', variantType: 'Showcase' },
            ],
            // a unit with every kind of art
            2000: [
                { id: '2001', family: 'hyperspace', variantType: 'Hyperspace' },
                { id: '2002', family: 'prestige', variantType: 'Standard Prestige' },
                { id: '2003', family: 'weeklyPlay', variantType: 'Weekly Play' },
                { id: '2004', family: 'promo', variantType: 'SQ Prize Wall' },
            ],
            // a card with only promos
            3000: [
                { id: '3001', family: 'weeklyPlay', variantType: 'Weekly Play' },
                { id: '3002', family: 'promo', variantType: 'Promo' },
            ],
        },
    };
    const catalogue = CardArtCatalogue.fromJson(catalogueJson);
    const noDice = () => {
        throw new Error('only Random rolls the dice');
    };
    const art = (id: string) => ({ root: '/card-art/v1', id });

    it('knows a choice a client sends, and nothing else', function() {
        expect(CardArtCatalogue.parseChoice('standard')).toBe(CardArtChoice.Standard);
        expect(CardArtCatalogue.parseChoice('best')).toBe(CardArtChoice.BestAvailable);
        expect(CardArtCatalogue.parseChoice('random')).toBe(CardArtChoice.Random);
        for (const notAChoice of ['fancy', 'Best', '', 1, null, undefined, { choice: 'best' }]) {
            expect(CardArtCatalogue.parseChoice(notAChoice)).withContext(JSON.stringify(notAChoice))
                .toBeUndefined();
        }
    });

    describe('Best available', function() {
        it('gives a leader its Showcase art', function() {
            expect(catalogue.pickArt('1000', CardArtChoice.BestAvailable, noDice)).toEqual(art('1002'));
        });

        it('gives another card its Prestige art, before Hyperspace', function() {
            expect(catalogue.pickArt('2000', CardArtChoice.BestAvailable, noDice)).toEqual(art('2002'));
        });

        it('gives a card its Hyperspace art when it has no finer one', function() {
            const hyperspaceAndPromos = CardArtCatalogue.fromJson({
                ...catalogueJson,
                cards: { 4000: [
                    { id: '4001', family: 'promo', variantType: 'Promo' },
                    { id: '4002', family: 'hyperspace', variantType: 'Hyperspace' },
                ] },
            });

            expect(hyperspaceAndPromos.pickArt('4000', CardArtChoice.BestAvailable, noDice)).toEqual(art('4002'));
        });

        it('never picks a Weekly Play or other promo art, so such a card keeps its standard art', function() {
            expect(catalogue.pickArt('3000', CardArtChoice.BestAvailable, noDice)).toBeUndefined();
        });
    });

    describe('Random alt', function() {
        it('picks any of a card\'s arts, the promos included, or its standard art', function() {
            // a card with 4 arts has 5 choices, the standard art last
            const picks = [0, 0.2, 0.4, 0.6, 0.8, 0.9999]
                .map((roll) => catalogue.pickArt('2000', CardArtChoice.Random, () => roll)?.id ?? 'standard');

            expect(picks).toEqual(['2001', '2002', '2003', '2004', 'standard', 'standard']);
        });
    });

    it('gives the standard art for Standard, and to a card with no alternate art whatever the choice', function() {
        expect(catalogue.pickArt('2000', CardArtChoice.Standard, noDice)).toBeUndefined();
        for (const choice of Object.values(CardArtChoice)) {
            expect(catalogue.pickArt('9999', choice, () => 0)).withContext(choice)
                .toBeUndefined();
        }
        expect(CardArtCatalogue.Empty.pickArt('2000', CardArtChoice.BestAvailable, noDice)).toBeUndefined();
    });

    describe('read from its JSON', function() {
        it('keeps only well-formed arts, and leaves out a card left with none', function() {
            const log = watchServerLog();
            const read = CardArtCatalogue.fromJson({
                imageRoot: '/card-art/v1/',
                cards: {
                    1000: [
                        { id: '1001', family: 'hyperspace', variantType: 'Hyperspace' },
                        { id: '../1002', family: 'showcase', variantType: 'Showcase' },
                        { id: '1003', family: 'gold', variantType: 'Gold' },
                        { id: '1004', family: 'prestige' },
                    ],
                    2000: [{ id: '2001 x', family: 'hyperspace', variantType: 'Hyperspace' }],
                    3000: 'not a list',
                },
            });

            expect(read.cardCount).toBe(1);
            // the trailing slash is dropped, so links have one
            expect(read.pickArt('1000', CardArtChoice.BestAvailable, noDice)).toEqual(art('1001'));
            expect(log.errors).not.toHaveBeenCalled();
        });

        it('has no arts when the image root is not a plain path on this server, or the card list is missing', function() {
            const log = watchServerLog();
            for (const imageRoot of ['https://elsewhere.example/art', 'card-art/v1', '/card art', '/card-art")', 42]) {
                expect(CardArtCatalogue.fromJson({ ...catalogueJson, imageRoot }).cardCount).withContext(String(imageRoot))
                    .toBe(0);
            }
            expect(CardArtCatalogue.fromJson({ imageRoot: '/card-art/v1' }).cardCount).toBe(0);
            expect(CardArtCatalogue.fromJson(null).cardCount).toBe(0);
            expect(log.errors).toHaveBeenCalledTimes(7);
        });
    });

    describe('read from a file', function() {
        let folder: string;

        beforeEach(function() {
            folder = fs.mkdtempSync(path.join(os.tmpdir(), 'card-art-'));
        });

        afterEach(function() {
            fs.rmSync(folder, { recursive: true, force: true });
        });

        it('reads the catalogue the deploy wrote', function() {
            const file = path.join(folder, 'catalogue.json');
            fs.writeFileSync(file, JSON.stringify(catalogueJson));

            const read = CardArtCatalogue.loadFile(file);

            expect(read.cardCount).toBe(3);
            expect(read.pickArt('1000', CardArtChoice.BestAvailable, noDice)).toEqual(art('1002'));
        });

        it('has no arts when no file is named or there is none, which is no error', function() {
            const log = watchServerLog();

            expect(CardArtCatalogue.loadFile(undefined)).toBe(CardArtCatalogue.Empty);
            expect(CardArtCatalogue.loadFile(path.join(folder, 'catalogue.json'))).toBe(CardArtCatalogue.Empty);
            expect(log.errors).not.toHaveBeenCalled();
        });

        it('has no arts when the file can\'t be read, and logs an error rather than stopping the server', function() {
            const file = path.join(folder, 'catalogue.json');
            fs.writeFileSync(file, '{ "imageRoot": "/card-art/v1", "cards": {');
            const log = watchServerLog();

            expect(CardArtCatalogue.loadFile(file)).toBe(CardArtCatalogue.Empty);
            expect(log.errors).toHaveBeenCalledTimes(1);
        });
    });
});
