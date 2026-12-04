import type { PhaseName } from './game/core/Constants';
import type { ICosmeticEntity } from './utils/cosmetics/CosmeticsInterfaces';
import type { CardArtChoice } from './utils/cardArt/CardArtCatalogue';

const defaultWindows = {
    setup: true,
    action: true,
    regroup: true
};

const defaultSettings = {
    optionSettings: {
        autoSingleTarget: true
    },
};

export interface IUser {
    username: string;
    id: string;
    blockList: string[];
    promptedActionWindows: Record<PhaseName, boolean>;
    settings: Partial<{
        optionSettings: Partial<{
            autoSingleTarget: boolean;
        }>;
    }>;
    cosmetics?: Partial<{
        cardback: ICosmeticEntity;
        background: ICosmeticEntity;
    }>;

    /** Which art this player's cards show, when the server has alternate arts; the standard art when omitted */
    cardArt?: CardArtChoice;
}

export function getUserWithDefaultsSet(user?: Partial<IUser> & Pick<IUser, 'username' | 'id'>): IUser | undefined {
    if (!user) {
        return undefined;
    }

    return {
        blockList: [],
        settings: defaultSettings,
        promptedActionWindows: defaultWindows,
        ...user
    };
}
