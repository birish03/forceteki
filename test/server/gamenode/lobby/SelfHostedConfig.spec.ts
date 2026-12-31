import { buildGameNodeConfigFromEnvironment } from '../../../../server/gamenode/GameNodeConfig';

/**
 * The game node's configuration for a self-hosted server: a private server where nobody signs in (the Twin Suns fork's
 * HOSTING.md). A deployed server without the self-hosting variables behaves as karabast.net always has.
 */
describe('Self-hosted game node configuration', function () {
    const production = { ENVIRONMENT: 'production' };

    it('is unchanged for a deployed server without the self-hosting variables', function () {
        expect(buildGameNodeConfigFromEnvironment(production)).toEqual(jasmine.objectContaining({
            allowAnonymousSpectators: false,
            allowAnonymousBestOfThree: false,
            allowAnonymousChat: false,
            enforceRematchCooldown: true,
            enforceNewLobbyWait: true,
            actionTimersEnabled: true,
            clientBaseUrl: 'https://karabast.net',
            allowAnonymousNicknames: false,
            allowAnonymousCosmetics: false,
        }));
    });

    it('lets anonymous players choose a nickname and cosmetics, chat, spectate and play best of three, with no timers, rematch cooldown or wait for a new lobby', function () {
        expect(buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true' })).toEqual(jasmine.objectContaining({
            allowAnonymousSpectators: true,
            allowAnonymousBestOfThree: true,
            allowAnonymousChat: true,
            enforceRematchCooldown: false,
            enforceNewLobbyWait: false,
            actionTimersEnabled: false,
            allowAnonymousNicknames: true,
            allowAnonymousCosmetics: true,
        }));
    });

    it('points lobby links at the client address it is given', function () {
        const config = buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true', CLIENT_BASE_URL: 'https://play.example.com' });

        expect(config.clientBaseUrl).toBe('https://play.example.com');
    });

    it('has bots only when BOTS_ENABLED is true, self-hosted or not', function () {
        expect(buildGameNodeConfigFromEnvironment(production).botsEnabled).toBeFalse();
        expect(buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true' }).botsEnabled).toBeFalse();
        expect(buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true', BOTS_ENABLED: 'true' }).botsEnabled).toBeTrue();
    });

    it('keeps profiles only on a self-hosted server that has a folder for them', function () {
        expect(buildGameNodeConfigFromEnvironment({ ...production, PROFILES_DIR: '/profiles' }).profilesFolder).toBeNull();
        expect(buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true' }).profilesFolder).toBeNull();
        expect(buildGameNodeConfigFromEnvironment({ ...production, SELF_HOSTED: 'true', PROFILES_DIR: '/profiles' }).profilesFolder).toBe('/profiles');
    });

    it('has a model for its LLM bots only when it is given both an endpoint and a model', function () {
        const llm = { LLM_BOT_ENDPOINT: 'http://localhost:11434/v1', LLM_BOT_MODEL: 'some-model' };

        expect(buildGameNodeConfigFromEnvironment(production).llmBots).toBeNull();
        expect(buildGameNodeConfigFromEnvironment({ ...production, LLM_BOT_ENDPOINT: llm.LLM_BOT_ENDPOINT }).llmBots).toBeNull();
        expect(buildGameNodeConfigFromEnvironment({ ...production, ...llm }).llmBots)
            .toEqual(jasmine.objectContaining({ endpoint: llm.LLM_BOT_ENDPOINT, model: llm.LLM_BOT_MODEL }));
    });
});
