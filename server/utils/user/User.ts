import { userOrLobbyNameContainsProfanity } from '../profanityFilter/ProfanityFilter';
import type { IModerationAction, IUserDataEntity, IUserPreferences } from '../../services/DynamoDBInterfaces';
import type { ICosmeticsSelection } from '../cosmetics/CosmeticsService';
import { CardArtCatalogue } from '../cardArt/CardArtCatalogue';

/**
 * Abstract base User class
 */
export abstract class User {
    /**
     * Checks if the user is authenticated (has an account)
     */
    public abstract isAuthenticatedUser(): boolean;

    /**
     * Checks if the user isn't authenticated (is anonymous)
     */
    public abstract isAnonymousUser(): boolean;

    /**
     * Gets the user's ID (either authenticated user ID or anonymous ID)
     */
    public abstract getId(): string;

    /**
     * Gets the user's username
     */
    public abstract getUsername(): string;

    /**
     * Gets a users welcomeMessage status
     */
    public abstract getShowWelcomeMessage(): boolean;

    /**
     * Gets a users welcomeMessage status
     */
    public abstract getUndoPopupSeenDate(): Date | null;

    /**
     * Gets the date the user last saw the timer tutorial popup
     */
    public abstract getTimerPopupSeenDate(): Date | null;

    /**
     * Gets the user's preferences
     */
    public abstract getPreferences(): IUserPreferences;

    /**
     * Sets the user's preferences
     */
    public abstract setPreferences(preferences: IUserPreferences): void;

    /**
     * Gets the object representation of the user for sending to the client
     */
    public abstract toJSON(): Record<string, any>;

    /**
     * The card back and table background this user chose, by cosmetic id: a signed-in user's saved preferences, or on a
     * server that allows it, what an anonymous player chose. An id the server doesn't know resolves to the default.
     */
    public getCosmeticsSelection(): ICosmeticsSelection | undefined {
        return this.getPreferences()?.cosmetics ?? undefined;
    }

    public abstract needsUsernameChange(): boolean;

    /**
     * Id of the UsernameChangesBlocked mod action whose one-time notice this user has acknowledged.
     */
    public abstract usernameChangesBlockedSeenActionId(): string | null;

    /**
     * Id of the ReportingDisabled mod action whose one-time notice this user has acknowledged.
     */
    public abstract reportingDisabledSeenActionId(): string | null;

    /**
     * Gets the user's moderation status
     */
    public abstract getModeration(): IModerationAction | null;

    /**
     * Whether this user has a client-provided ID (as opposed to a server-generated UUID).
     * Used for DAU tracking to avoid counting manufactured anonymous IDs.
     */
    public hasClientProvidedId(): boolean {
        return true;
    }
}

/**
 * Represents an authenticated user with a full account
 */
export class AuthenticatedUser extends User {
    public userData: IUserDataEntity;

    public constructor(userData: IUserDataEntity) {
        super();
        this.userData = userData;
    }

    public isAuthenticatedUser(): boolean {
        return true;
    }

    public isAnonymousUser(): boolean {
        return false;
    }

    public getId(): string {
        return this.userData.id;
    }

    public getShowWelcomeMessage(): boolean {
        return this.userData.showWelcomeMessage;
    }

    public getUndoPopupSeenDate(): Date | null {
        return this.userData.undoPopupSeenDate ? new Date(this.userData.undoPopupSeenDate) : null;
    }

    public getTimerPopupSeenDate(): Date | null {
        return this.userData.timerPopupSeenDate ? new Date(this.userData.timerPopupSeenDate) : null;
    }

    public getUsername(): string {
        return this.userData.username;
    }

    public getPreferences(): IUserPreferences {
        return this.userData.preferences;
    }

    public setPreferences(preferences: IUserPreferences) {
        this.userData.preferences = preferences;
    }

    public needsUsernameChange(): boolean {
        // undefined = false
        return !!this.userData.needsUsernameChange;
    }

    public usernameChangesBlockedSeenActionId(): string | null {
        return this.userData.usernameChangesBlockedSeenActionId ?? null;
    }

    public reportingDisabledSeenActionId(): string | null {
        return this.userData.reportingDisabledSeenActionId ?? null;
    }

    public getModeration(): IModerationAction | null {
        return this.userData.moderation ?? null;
    }

    public toJSON(): Record<string, any> {
        return {
            id: this.getId(),
            username: this.getUsername(),
            isAuthenticated: this.isAuthenticatedUser(),
            isAnonymousUser: this.isAnonymousUser(),
            preferences: this.getPreferences(),
        };
    }
}

/**
 * Represents an anonymous user without an account
 */
export class AnonymousUser extends User {
    /**
     * The display name for an anonymous user, derived from their id. Must stay in step with the
     * format the client shows (`anonymous ` plus the first 6 characters of the id).
     */
    public static usernameForId(id: string): string {
        return `anonymous ${id.substring(0, 6)}`;
    }

    /** The shortest and longest nickname an anonymous player may choose (on a server that allows nicknames) */
    public static readonly NicknameLength = { min: 2, max: 20 };

    /**
     * A nickname as an anonymous player may use it: spaces trimmed and collapsed, 2-20 letters, digits, spaces and
     * `_ - . '`, and no profanity (the filter used for usernames and lobby names). Returns null for anything else.
     */
    public static normalizeNickname(nickname: unknown): string | null {
        if (typeof nickname !== 'string') {
            return null;
        }

        const normalized = nickname.trim().replace(/\s+/g, ' ');
        if (normalized.length < AnonymousUser.NicknameLength.min || normalized.length > AnonymousUser.NicknameLength.max) {
            return null;
        }
        if (!(/^[\p{L}\p{N} _.'-]+$/u).test(normalized) || userOrLobbyNameContainsProfanity(normalized)) {
            return null;
        }
        return normalized;
    }

    /** The longest cosmetic id an anonymous player may send */
    public static readonly MaxCosmeticIdLength = 128;

    /**
     * A card back, background and card art choice as an anonymous player may send it (on a server that allows it): the
     * ids that are strings of a sensible length, a card art choice that is one, and nothing else. Whether an id is in the
     * catalogue is checked when the choice is resolved, which falls back to the default. Returns null for anything that
     * isn't an object.
     */
    public static normalizeCosmeticsSelection(selection: unknown): ICosmeticsSelection | null {
        if (selection == null || typeof selection !== 'object' || Array.isArray(selection)) {
            return null;
        }

        const idOrUndefined = (value: unknown) =>
            (typeof value === 'string' && value.length > 0 && value.length <= AnonymousUser.MaxCosmeticIdLength ? value : undefined);
        const cardback = idOrUndefined(Reflect.get(selection, 'cardback'));
        const background = idOrUndefined(Reflect.get(selection, 'background'));
        const cardArt = CardArtCatalogue.parseChoice(Reflect.get(selection, 'cardArt'));

        return {
            ...(cardback ? { cardback } : {}),
            ...(background ? { background } : {}),
            ...(cardArt ? { cardArt } : {}),
        };
    }

    public id: string;
    public username: string;
    private readonly _hasClientProvidedId: boolean;
    private cosmeticsSelection?: ICosmeticsSelection;

    public constructor(id: string, username: string = 'Anonymous', hasClientProvidedId: boolean = false) {
        super();
        this.id = id;
        this.username = username;
        this._hasClientProvidedId = hasClientProvidedId;
    }

    public override hasClientProvidedId(): boolean {
        return this._hasClientProvidedId;
    }

    public isAuthenticatedUser(): boolean {
        return false;
    }

    public isAnonymousUser(): boolean {
        return true;
    }

    public getId(): string {
        return this.id;
    }

    public needsUsernameChange(): boolean {
        return false;
    }

    public usernameChangesBlockedSeenActionId(): string | null {
        return null;
    }

    public reportingDisabledSeenActionId(): string | null {
        return null;
    }

    public getUsername(): string {
        return this.username;
    }

    public getPreferences(): IUserPreferences {
        return null;
    }

    public setPreferences(_preferences: IUserPreferences) {
        throw new Error('Anonymous users do not support preferences.');
    }

    public override getCosmeticsSelection(): ICosmeticsSelection | undefined {
        return this.cosmeticsSelection;
    }

    /** Sets the anonymous player's card back, background and card art choice (see {@link normalizeCosmeticsSelection}) */
    public setCosmeticsSelection(selection: ICosmeticsSelection | undefined): void {
        this.cosmeticsSelection = selection;
    }

    public override getShowWelcomeMessage(): boolean {
        return false;
    }

    public override getUndoPopupSeenDate(): Date | null {
        return null;
    }

    public override getTimerPopupSeenDate(): Date | null {
        return null;
    }

    public getModeration(): IModerationAction | null {
        return null;
    }

    public toJSON(): Record<string, any> {
        return {
            id: this.getId(),
            username: this.getUsername(),
            isAuthenticated: this.isAuthenticatedUser(),
            isAnonymousUser: this.isAnonymousUser(),
            preferences: this.getPreferences(),
        };
    }
}