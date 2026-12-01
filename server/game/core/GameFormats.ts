import { SwuGameFormat } from './Constants';

/** How many players a game in a given format seats. */
export interface IFormatPlayerCount {
    min: number;
    max: number;
}

const formatPlayerCounts = new Map<SwuGameFormat, IFormatPlayerCount>([
    [SwuGameFormat.TwinSuns, { min: 3, max: 4 }],
]);

const twoPlayers: IFormatPlayerCount = { min: 2, max: 2 };

/** The number of players a format seats. Every format is two-player unless listed here. */
export function getFormatPlayerCount(format: SwuGameFormat): IFormatPlayerCount {
    return formatPlayerCounts.get(format) ?? twoPlayers;
}

/**
 * Whether a format's action phase uses the Initiative, Plan and Blast counters and the Twin Suns passing rules
 * (CR 12.5-12.6). Faux Suns is Twin Suns played 1v1.
 */
export function formatUsesClaimCounters(format: SwuGameFormat): boolean {
    return format === SwuGameFormat.FauxSuns || format === SwuGameFormat.TwinSuns;
}
