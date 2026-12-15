import type { ICardProfile } from './CardProfile';
import { CardThreat, KillPriority } from './CardProfile';

/**
 * Track B, B6: people's corrections of the profiles the model read (CardProfileData.ts), by internal name: only the fields
 * that change. Read over the model's, and kept when the cards are read again. Say why in a comment beside each.
 */
export const CARD_PROFILE_CORRECTIONS: Readonly<Record<string, Partial<ICardProfile>>> = {
    // made to be given away: his ability strengthens his controller's enemies, so he is worth nothing more to whoever
    // has him (the model read "severe", as if he were a threat to his controller's opponents)
    'galen-erso#destroying-his-creation': { threat: CardThreat.None, kill: KillPriority.Avoid },
};
