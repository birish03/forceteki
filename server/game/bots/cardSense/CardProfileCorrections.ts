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

    // B6, 2026-12-14: read again with a narrower "avoid", the model still rated these avoid; their When Defeated is small
    // (a card, a little healing or damage, a token), or symmetric, or the controller's own cost: worth defeating as usual
    'bokatan-kryze#fighting-for-mandalore': { kill: KillPriority.Normal },
    'cobb-vanth#the-marshal': { kill: KillPriority.Normal },
    'desperate-commando': { kill: KillPriority.Normal },
    'enoch#solemn-servant': { kill: KillPriority.Normal },
    'hk87-assassin-droid': { kill: KillPriority.Normal },
    'imperial-door-technician': { kill: KillPriority.Normal },
    'nightsister-warrior': { kill: KillPriority.Normal },
    'onyx-squadron-brute': { kill: KillPriority.Normal },
    'oomseries-officer': { kill: KillPriority.Normal },
    'quigon-jinn#the-negotiations-will-be-short': { kill: KillPriority.Normal },
    'rodian-bondsman': { kill: KillPriority.Normal },
    'scarif-lieutenant': { kill: KillPriority.Normal },
    'stolen-athauler': { kill: KillPriority.Normal },
    'targeted-for-removal': { kill: KillPriority.Normal },
    'tauntaun-mount': { kill: KillPriority.Normal },
    'val#its-been-a-ride-babe': { kill: KillPriority.Normal },
    'wartime-mercenaries': { kill: KillPriority.Normal },
    'yoda#old-master': { kill: KillPriority.Normal },
    'zygerrian-starhopper': { kill: KillPriority.Normal },

    // B6, 2026-12-14: their deaths help the players who defeat them (a resource readied for each opponent), and a unit's own
    // Bounty goes to whoever defeats it; the model rated them avoid or normal
    'emissarys-sheathipede': { kill: KillPriority.High },
    'wartime-profiteer': { kill: KillPriority.High },
    'cartel-turncoat': { kill: KillPriority.High },
    'clone-deserter': { kill: KillPriority.High },
    'fortune-and-glory#hondos-luxury-yacht': { kill: KillPriority.High },
    'guavian-antagonizer': { kill: KillPriority.High },
    'hylobon-enforcer': { kill: KillPriority.High },
    'outlaw-corona': { kill: KillPriority.High },
};
