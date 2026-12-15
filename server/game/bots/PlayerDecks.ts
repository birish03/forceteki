import type { ISwuDbFormatCardEntry, ISwuDbFormatDecklist } from '../../utils/deck/DeckInterfaces';

/** A Twin Suns deck runs one copy of each card */
const oneEach = (setCodes: string[]): ISwuDbFormatCardEntry[] => setCodes.map((id) => ({ id, count: 1 }));

const author = 'a player of the group';

/**
 * Track B (B6): Twin Suns decks the user plays, for testing bots on decks other than the precons (`--decks lists` in
 * self-play). Each comment is how the user plays it (2026-12-14). Copied from swudb.com that day.
 */
export const playerDecks: readonly ISwuDbFormatDecklist[] = [
    /**
     * Andor and Rogue One (https://swudb.com/deck/gofmbupc): Experience tokens make its units stronger, and Credit
     * tokens are given away to make deals and keep the other players friendly. Saw Gerrera sends units into others and sacrifices them when it pays: when the extra 2 damage
     * kills a big unit, or brings a player's base down along with everyone else's attacks. Many Rebel cards help each other.
     */
    {
        metadata: { name: 'Andor and Rogue One', author },
        leader: { id: 'LAW_006', count: 1 },
        secondleader: { id: 'LAW_001', count: 1 },
        base: { id: 'SOR_030', count: 1 },
        deck: oneEach([
            'HMW_119', 'HMW_136', 'JTL_048', 'JTL_070', 'JTL_073', 'JTL_074', 'JTL_095', 'JTL_096',
            'JTL_117', 'JTL_119', 'JTL_124', 'JTL_146', 'JTL_153', 'JTL_177', 'JTL_260', 'LAW_040',
            'LAW_046', 'LAW_047', 'LAW_056', 'LAW_057', 'LAW_067', 'LAW_079', 'LAW_104', 'LAW_105',
            'LAW_119', 'LAW_132', 'LAW_142', 'LAW_146', 'LAW_159', 'LAW_161', 'LAW_162', 'LAW_165',
            'LAW_169', 'LAW_187', 'LAW_191', 'LAW_204', 'LAW_221', 'LAW_233', 'LAW_246', 'LOF_068',
            'SEC_042', 'SEC_046', 'SEC_055', 'SEC_073', 'SEC_077', 'SEC_103', 'SEC_114', 'SEC_130',
            'SEC_146', 'SEC_148', 'SEC_150', 'SEC_152', 'SEC_153', 'SEC_156', 'SEC_157', 'SEC_158',
            'SEC_172', 'SEC_174', 'SEC_180', 'SEC_198', 'SEC_207', 'SEC_210', 'SEC_224', 'SEC_229',
            'SEC_248', 'SEC_252', 'SEC_257', 'SHD_105', 'SHD_148', 'SOR_074', 'SOR_094', 'SOR_096',
            'SOR_125', 'SOR_145', 'SOR_156', 'SOR_237', 'SOR_241', 'SOR_242', 'TS26_018', 'TWI_143',
        ]),
    },

    /**
     * Luke and Leia, Battle of Endor (https://swudb.com/deck/FrTyKdEXpRr): a simple Rebel deck on a Battle of Endor
     * theme. Leia's leader action attacks with two Rebel units at a time; Luke gives Restore. Deploying Luke as soon as
     * there are 7 resources makes the most of his unit side, which heals 2 damage from the base whenever a friendly unit
     * attacks.
     */
    {
        // a deck's name, which no client draws as a trait
        // eslint-disable-next-line forceteki/no-raw-token-text
        metadata: { name: 'Luke and Leia, Battle of Endor', author },
        leader: { id: 'SOR_009', count: 1 },
        secondleader: { id: 'ASH_005', count: 1 },
        base: { id: 'HMW_029', count: 1 },
        deck: oneEach([
            'ASH_059', 'ASH_061', 'ASH_065', 'ASH_066', 'ASH_106', 'ASH_108', 'ASH_110', 'ASH_112',
            'ASH_129', 'ASH_153', 'ASH_158', 'ASH_159', 'ASH_162', 'ASH_166', 'ASH_255', 'ASH_256',
            'HMW_045', 'HMW_081', 'HMW_115', 'HMW_116', 'HMW_117', 'HMW_126', 'HMW_136', 'HMW_163',
            'HMW_164', 'HMW_170', 'HMW_176', 'HMW_177', 'HMW_193', 'HMW_257', 'HMW_266', 'JTL_044',
            'JTL_054', 'JTL_055', 'JTL_057', 'JTL_071', 'JTL_096', 'JTL_097', 'JTL_103', 'JTL_117',
            'JTL_146', 'JTL_149', 'JTL_150', 'JTL_153', 'JTL_156', 'JTL_168', 'JTL_172', 'JTL_177',
            'JTL_245', 'JTL_246', 'JTL_249', 'JTL_252', 'JTL_253', 'JTL_260', 'LAW_037', 'LAW_062',
            'LAW_108', 'LAW_109', 'LAW_110', 'LAW_129', 'LAW_145', 'LAW_154', 'LAW_180', 'LAW_201',
            'LAW_202', 'LAW_254', 'LOF_064', 'LOF_107', 'LOF_166', 'SEC_052', 'SEC_061', 'SEC_093',
            'SEC_150', 'SEC_250', 'SEC_258', 'SOR_046', 'SOR_070', 'SOR_074', 'SOR_097', 'SOR_237',
        ]),
    },

    /**
     * Krennic and Thrawn, Defeat It All (https://swudb.com/deck/DVRlGGtsmVRR): aggressive, and among the strongest. It
     * defeats its own units for Credit tokens: nearly every unit has a good When Defeated ability, which Thrawn's leader ability can use twice. A unit attacks first if it can, and then Krennic
     * defeats it for a Credit; sometimes it is worth playing one only to defeat it. A Battle Droid another player gives it with
     * Count Dooku is always defeated so. The Credits pay for big units early, and for wiping the board. Krennic's unit side is
     * huge with another high-power friendly unit: its When Deployed hit deals damage without attacking, a good way to get rid
     * of a big ship.
     */
    {
        metadata: { name: 'Krennic and Thrawn, Defeat It All', author },
        leader: { id: 'LAW_008', count: 1 },
        secondleader: { id: 'JTL_002', count: 1 },
        base: { id: 'SEC_023', count: 1 },
        deck: oneEach([
            'ASH_029', 'ASH_032', 'ASH_045', 'ASH_048', 'ASH_050', 'ASH_053', 'ASH_080', 'ASH_089',
            'ASH_091', 'ASH_097', 'ASH_103', 'ASH_116', 'ASH_133', 'ASH_134', 'ASH_165', 'ASH_167',
            'ASH_184', 'ASH_245', 'HMW_159', 'JTL_032', 'JTL_033', 'JTL_039', 'JTL_040', 'JTL_042',
            'JTL_060', 'JTL_063', 'JTL_073', 'JTL_087', 'JTL_119', 'JTL_127', 'JTL_132', 'JTL_142',
            'JTL_143', 'JTL_162', 'JTL_163', 'JTL_170', 'JTL_181', 'LAW_039', 'LAW_043', 'LAW_044',
            'LAW_097', 'LAW_101', 'LAW_102', 'LAW_119', 'LAW_121', 'LAW_123', 'LAW_131', 'LAW_159',
            'LAW_166', 'LAW_167', 'LAW_169', 'LAW_178', 'LAW_189', 'LAW_191', 'LAW_195', 'LAW_201',
            'LOF_059', 'LOF_064', 'SEC_039', 'SEC_055', 'SEC_059', 'SEC_070', 'SEC_090', 'SEC_108',
            'SEC_119', 'SEC_132', 'SEC_136', 'SEC_165', 'SEC_176', 'SEC_263', 'SOR_067', 'SOR_126',
            'SOR_132', 'TWI_032', 'TWI_033', 'TWI_039', 'TWI_131', 'TWI_132', 'TWI_164', 'TWI_169',
        ]),
    },
];
