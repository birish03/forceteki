import type { ISwuDbFormatCardEntry, ISwuDbFormatDecklist } from '../../utils/deck/DeckInterfaces';

/** A Twin Suns deck runs one copy of each card */
const oneEach = (setCodes: string[]): ISwuDbFormatCardEntry[] => setCodes.map((id) => ({ id, count: 1 }));

const author = '2026 Twin Suns precon';

/**
 * Track B: the four preconstructed decks of the 2026 Twin Suns product, which bots play (`readyMadeBotDecks` in `BotDecks.ts`).
 * Each is 80 cards, one copy each: 32 new TS26 cards and reprints. Copied from these swudb.com lists (2026-12-07):
 * - Aggressive Negotiations: https://swudb.com/deck/lNGmdeDJ
 * - Master and Apprentice: https://swudb.com/deck/ARsLvRtg
 * - Blood Brothers: https://swudb.com/deck/xlldnqWtCByE
 * - Against the Odds: https://swudb.com/deck/dPXfuqaGQ
 */
export const twinSunsPreconDecks: readonly ISwuDbFormatDecklist[] = [
    {
        metadata: { name: 'Aggressive Negotiations', author },
        leader: { id: 'TS26_002', count: 1 },
        secondleader: { id: 'TS26_004', count: 1 },
        base: { id: 'TS26_011', count: 1 },
        deck: oneEach([
            'JTL_064', 'JTL_068', 'JTL_160', 'JTL_170', 'LAW_048', 'LOF_059', 'LOF_095', 'LOF_144',
            'LOF_162', 'LOF_254', 'SEC_063', 'SEC_111', 'SEC_146', 'SEC_176', 'SEC_179', 'SEC_254',
            'SHD_055', 'SHD_105', 'SHD_115', 'SHD_153', 'SOR_044', 'SOR_095', 'SOR_104', 'SOR_148',
            'SOR_149', 'SOR_160', 'TS26_014', 'TS26_015', 'TS26_017', 'TS26_018', 'TS26_019', 'TS26_020',
            'TS26_023', 'TS26_024', 'TS26_025', 'TS26_040', 'TS26_041', 'TS26_042', 'TS26_043', 'TS26_044',
            'TS26_045', 'TS26_046', 'TS26_047', 'TS26_053', 'TS26_054', 'TS26_055', 'TS26_056', 'TS26_057',
            'TS26_060', 'TS26_061', 'TS26_062', 'TS26_064', 'TS26_066', 'TS26_067', 'TS26_068', 'TS26_071',
            'TS26_072', 'TS26_084', 'TWI_043', 'TWI_046', 'TWI_050', 'TWI_056', 'TWI_070', 'TWI_090',
            'TWI_091', 'TWI_092', 'TWI_097', 'TWI_106', 'TWI_107', 'TWI_109', 'TWI_114', 'TWI_129',
            'TWI_141', 'TWI_142', 'TWI_144', 'TWI_149', 'TWI_169', 'TWI_173', 'TWI_240', 'TWI_251',
        ]),
    },
    {
        metadata: { name: 'Master and Apprentice', author },
        leader: { id: 'TS26_007', count: 1 },
        secondleader: { id: 'TS26_001', count: 1 },
        base: { id: 'TS26_010', count: 1 },
        deck: oneEach([
            'JTL_033', 'JTL_071', 'JTL_191', 'JTL_229', 'LAW_097', 'LOF_065', 'LOF_110', 'LOF_120',
            'SEC_033', 'SEC_039', 'SEC_091', 'SEC_118', 'SEC_123', 'SEC_215', 'SEC_217', 'SEC_263',
            'SHD_029', 'SHD_031', 'SHD_071', 'SHD_085', 'SOR_038', 'SOR_071', 'SOR_092', 'SOR_122',
            'SOR_178', 'SOR_186', 'TS26_013', 'TS26_015', 'TS26_016', 'TS26_017', 'TS26_027', 'TS26_033',
            'TS26_037', 'TS26_038', 'TS26_042', 'TS26_043', 'TS26_044', 'TS26_045', 'TS26_047', 'TS26_048',
            'TS26_049', 'TS26_050', 'TS26_051', 'TS26_052', 'TS26_053', 'TS26_054', 'TS26_056', 'TS26_060',
            'TS26_061', 'TS26_073', 'TS26_074', 'TS26_075', 'TS26_076', 'TS26_077', 'TS26_078', 'TS26_079',
            'TS26_081', 'TS26_083', 'TWI_031', 'TWI_033', 'TWI_036', 'TWI_079', 'TWI_080', 'TWI_081',
            'TWI_084', 'TWI_085', 'TWI_113', 'TWI_128', 'TWI_180', 'TWI_181', 'TWI_183', 'TWI_185',
            'TWI_187', 'TWI_190', 'TWI_207', 'TWI_210', 'TWI_229', 'TWI_230', 'TWI_238', 'TWI_252',
        ]),
    },
    {
        metadata: { name: 'Blood Brothers', author },
        leader: { id: 'TS26_003', count: 1 },
        secondleader: { id: 'TS26_005', count: 1 },
        base: { id: 'TS26_012', count: 1 },
        deck: oneEach([
            'JTL_119', 'JTL_123', 'JTL_184', 'JTL_192', 'JTL_224', 'JTL_225', 'LAW_060', 'LAW_070',
            'LAW_075', 'LAW_081', 'LAW_082', 'LAW_135', 'LAW_159', 'LAW_173', 'LAW_217', 'LOF_081',
            'LOF_085', 'LOF_107', 'LOF_113', 'LOF_116', 'LOF_131', 'LOF_136', 'LOF_179', 'LOF_183',
            'LOF_210', 'LOF_228', 'SEC_079', 'SEC_086', 'SEC_140', 'SEC_166', 'SEC_226', 'SHD_080',
            'SHD_084', 'SHD_090', 'SHD_124', 'SHD_134', 'SHD_136', 'SHD_172', 'SHD_185', 'SHD_244',
            'SOR_126', 'SOR_133', 'SOR_134', 'SOR_137', 'SOR_219', 'TS26_021', 'TS26_022', 'TS26_024',
            'TS26_025', 'TS26_026', 'TS26_027', 'TS26_028', 'TS26_029', 'TS26_030', 'TS26_051', 'TS26_052',
            'TS26_053', 'TS26_054', 'TS26_056', 'TS26_057', 'TS26_058', 'TS26_059', 'TS26_060', 'TS26_065',
            'TS26_066', 'TS26_067', 'TS26_068', 'TS26_070', 'TS26_071', 'TS26_072', 'TS26_074', 'TS26_076',
            'TS26_077', 'TS26_080', 'TS26_081', 'TS26_082', 'TS26_083', 'TWI_132', 'TWI_137', 'TWI_225',
        ]),
    },
    {
        metadata: { name: 'Against the Odds', author },
        leader: { id: 'TS26_008', count: 1 },
        secondleader: { id: 'TS26_006', count: 1 },
        base: { id: 'TS26_009', count: 1 },
        deck: oneEach([
            'JTL_051', 'JTL_151', 'JTL_180', 'LAW_045', 'LAW_083', 'LAW_246', 'LOF_044', 'LOF_192',
            'LOF_199', 'LOF_207', 'LOF_226', 'SEC_043', 'SEC_057', 'SEC_058', 'SEC_070', 'SEC_200',
            'SEC_232', 'SEC_233', 'SHD_043', 'SHD_146', 'SHD_154', 'SOR_045', 'SOR_049', 'SOR_065',
            'SOR_067', 'SOR_077', 'SOR_140', 'SOR_141', 'SOR_145', 'SOR_150', 'SOR_162', 'SOR_171',
            'SOR_173', 'SOR_189', 'SOR_193', 'SOR_199', 'SOR_204', 'SOR_217', 'SOR_220', 'SOR_221',
            'TS26_020', 'TS26_030', 'TS26_031', 'TS26_032', 'TS26_034', 'TS26_035', 'TS26_036', 'TS26_037',
            'TS26_039', 'TS26_041', 'TS26_042', 'TS26_043', 'TS26_045', 'TS26_047', 'TS26_048', 'TS26_062',
            'TS26_063', 'TS26_065', 'TS26_066', 'TS26_067', 'TS26_068', 'TS26_069', 'TS26_071', 'TS26_076',
            'TS26_077', 'TS26_078', 'TS26_079', 'TS26_080', 'TS26_081', 'TS26_082', 'TS26_083', 'TS26_084',
            'TWI_044', 'TWI_052', 'TWI_064', 'TWI_146', 'TWI_147', 'TWI_171', 'TWI_172', 'TWI_174',
        ]),
    },
];
