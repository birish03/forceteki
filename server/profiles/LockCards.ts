/** A card on the picture lock: well known, and unlike the others at a glance */
export interface ILockCard {

    /** The printing whose image is shown, as decklists write it. Picks are kept by it, so a card on this list has to stay. */
    id: string;
    name: string;
}

/** The cards a profile's picture lock is picked from: three of them, in order */
export const lockCards: readonly ILockCard[] = [
    { id: 'SOR_045', name: 'Yoda' },
    { id: 'SOR_087', name: 'Darth Vader' },
    { id: 'SOR_196', name: 'Chewbacca' },
    { id: 'TWI_193', name: 'R2-D2' },
    { id: 'SEC_093', name: 'C-3PO' },
    { id: 'SOR_179', name: 'Boba Fett' },
    { id: 'LOF_246', name: 'Grogu' },
    { id: 'TWI_194', name: 'Ahsoka Tano' },
    { id: 'SOR_193', name: 'Millennium Falcon' },
    { id: 'SHD_158', name: 'Rancor' },
    { id: 'LOF_254', name: 'Porg' },
    { id: 'SOR_181', name: 'Jabba the Hutt' },
];

/** How many cards a lock is */
export const lockLength = 3;

/** Whether these are different cards of the list, as many as a lock takes */
export function isLockPick(picks: unknown): picks is string[] {
    return Array.isArray(picks) && picks.length === lockLength && new Set(picks).size === lockLength &&
      picks.every((pick) => lockCards.some((card) => card.id === pick));
}
