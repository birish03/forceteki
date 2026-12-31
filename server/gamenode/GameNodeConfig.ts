import type { ILlmClientConfig } from '../utils/llm/LlmClient';
import { buildLlmClientConfigFromEnvironment } from '../utils/llm/LlmClient';

export enum MatchmakingCompetitivenessPreferencePolicyKey {
    SamePreferenceOnlyDurationMs = 'samePreferenceOnlyDurationMs',
    NoPreferenceDurationMs = 'noPreferenceDurationMs',
}

export interface IMatchmakingPreferencePolicy {
    [MatchmakingCompetitivenessPreferencePolicyKey.SamePreferenceOnlyDurationMs]: number;
    [MatchmakingCompetitivenessPreferencePolicyKey.NoPreferenceDurationMs]: number;
}

export const defaultMatchmakingPreferencePolicy: Readonly<IMatchmakingPreferencePolicy> = {
    [MatchmakingCompetitivenessPreferencePolicyKey.SamePreferenceOnlyDurationMs]: 15_000,
    [MatchmakingCompetitivenessPreferencePolicyKey.NoPreferenceDurationMs]: 15_000,
};

/**
 * Behavioural configuration for the game node.
 *
 * These were previously read from `process.env.ENVIRONMENT` at each use site, which made them
 * invisible to callers and impossible to exercise: a test process has to run as `development` to
 * avoid needing AWS credentials, which silently put it on the permissive side of every one of these
 * branches - including the anonymous-user restrictions that most warrant testing.
 *
 * Gathering them here keeps a single description of how the node behaves, and lets a caller ask for
 * production behaviour without also asking for production infrastructure.
 */
export interface IGameNodeConfig {

    /** Whether anonymous (not logged in) users may connect as spectators. */
    allowAnonymousSpectators: boolean;

    /** Whether anonymous users may create, join or queue for a public best-of-three. */
    allowAnonymousBestOfThree: boolean;

    /** Whether anonymous users may chat, and whether chat stays open against an anonymous opponent. */
    allowAnonymousChat: boolean;

    /** Whether the cooldown that stops two players immediately rematching is applied. */
    enforceRematchCooldown: boolean;

    /**
     * Whether a player who leaves a game still in progress must wait before creating or joining another lobby: 60 seconds
     * from their last action in it, or 20 seconds after dropping out of a matchmaking countdown. Without the wait, the
     * new lobby takes them out of the old one straight away.
     */
    enforceNewLobbyWait: boolean;

    /** Preference search windows; omitted policies use defaultMatchmakingPreferencePolicy. */
    matchmakingPreferencePolicy?: Readonly<IMatchmakingPreferencePolicy>;

    /** Whether public and quick-match games use action timers. */
    actionTimersEnabled: boolean;

    /** Origin used to build the lobby and spectate links handed to clients. */
    clientBaseUrl: string;

    /** Whether periodic heap, CPU, event loop and GC sampling runs. */
    metricsLoggingEnabled: boolean;

    /**
     * Whether an anonymous player may choose a nickname to play under (a self-hosted server, where nobody signs in).
     * Otherwise an anonymous player's name is derived from their id.
     */
    allowAnonymousNicknames: boolean;

    /**
     * Whether an anonymous player may choose a card back and table background (a self-hosted server, where nobody signs
     * in): the choice comes with their identity and can be changed with the `setCosmetics` lobby command. Otherwise only
     * a signed-in player's saved preferences choose them.
     */
    allowAnonymousCosmetics: boolean;

    /**
     * Track B (bots): whether the host of a private Twin Suns lobby may add bots to its empty seats, with the `addBot`
     * lobby command. Off unless `BOTS_ENABLED=true`, so a server only has bots once they are wanted.
     */
    botsEnabled: boolean;

    /**
     * Where the catalogue of alternate card arts is (the Twin Suns fork's alt arts: `selfhost/deploy.sh` writes it and the
     * engine container has it mounted). Unset, or no file there, and every card shows its standard art.
     */
    cardArtCataloguePath: string | undefined;

    /** Track L (LLM bots): the language model the Diplomat bots ask. Null, and there is none: they play as Hard. */
    llmBots: ILlmClientConfig | null;

    /**
     * Track B, B6: the folder the players' notes on moves are written to (the play test's, on the PC that runs it). Null,
     * and the players have no note box.
     */
    moveNotesFolder: string | null;

    /**
     * Where players' profiles and their Twin Suns decks are kept (a self-hosted server). Null, and there are no profiles:
     * decks stay in each player's browser.
     */
    profilesFolder: string | null;
}

/**
 * Builds the config from environment variables, reproducing the behaviour the game node had when
 * each of these was read inline. `development` is the permissive local-dev profile; anything else is
 * treated as a deployed environment.
 *
 * Two variables are for a self-hosted server (a private server for a group of friends, see the Twin Suns fork's
 * long-term-project-docs/twin-suns-fork/HOSTING.md):
 * - `SELF_HOSTED=true`: nobody signs in, so anonymous players choose a nickname, card back and table background, may chat
 *   and spectate, and there are no action timers, rematch cooldown or wait before a new lobby after leaving a game.
 * - `CLIENT_BASE_URL`: the address of the client, which lobby and spectate links point at (karabast.net otherwise).
 *
 * `BOTS_ENABLED=true` lets the host of a private Twin Suns lobby add bots (Track B, `long-term-project-docs/twin-suns-fork/TRACK-B-BOTS.md`).
 * `LLM_BOT_ENDPOINT`, `LLM_BOT_MODEL` and the rest name the model its LLM bots ask ({@link buildLlmClientConfigFromEnvironment}).
 * `BOT_NOTES_DIR` is a folder for players' notes on moves in games against bots (Track B, B6: the play test on the user's PC).
 * `PROFILES_DIR` is the folder a self-hosted server keeps players' profiles and decks in ({@link IGameNodeConfig.profilesFolder}).
 * `CARD_ART_CATALOGUE` is the path of the alternate card art catalogue (roadmap Phase 6b.2), for a server that has the arts.
 */
export function buildGameNodeConfigFromEnvironment(env: NodeJS.ProcessEnv = process.env): IGameNodeConfig {
    const isDevelopment = env.ENVIRONMENT === 'development';
    const isSelfHosted = env.SELF_HOSTED === 'true';

    return {
        allowAnonymousSpectators: isDevelopment || isSelfHosted,
        allowAnonymousBestOfThree: isSelfHosted || (isDevelopment && env.FORCE_BLOCK_BO3_ANON_LOCAL !== 'true'),
        allowAnonymousChat: isSelfHosted || (isDevelopment && env.FORCE_ENABLE_ANON_CHAT === 'true'),
        enforceRematchCooldown: !isDevelopment && !isSelfHosted,
        enforceNewLobbyWait: !isSelfHosted,
        matchmakingPreferencePolicy: { ...defaultMatchmakingPreferencePolicy },
        actionTimersEnabled: !isSelfHosted && (!isDevelopment || env.USE_LOCAL_ACTION_TIMER === 'true'),
        clientBaseUrl: env.CLIENT_BASE_URL || (isDevelopment ? 'http://localhost:3000' : 'https://karabast.net'),
        metricsLoggingEnabled: !isDevelopment || env.FORCE_ENABLE_STATS_LOGGING === 'true',
        allowAnonymousNicknames: isSelfHosted,
        allowAnonymousCosmetics: isSelfHosted,
        botsEnabled: env.BOTS_ENABLED === 'true',
        cardArtCataloguePath: env.CARD_ART_CATALOGUE || undefined,
        llmBots: buildLlmClientConfigFromEnvironment(env),
        moveNotesFolder: env.BOT_NOTES_DIR || null,
        profilesFolder: (isSelfHosted && env.PROFILES_DIR) || null,
    };
}
