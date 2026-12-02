import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import { AnonymousUser } from '../../../../server/utils/user/User';

/**
 * On a self-hosted server nobody signs in: each player chooses a nickname, which the client sends with its anonymous
 * identity (the Twin Suns fork's roadmap, Phase 7a.2). The server names the player after it, after checking it.
 */
describe('Nicknames on a self-hosted server', function () {
    serverIntegration(function (contextRef) {
        it('names an anonymous player after the nickname they chose, as everyone in the lobby sees them', async function () {
            const { harness } = contextRef;
            const owner = await harness.openLobbyAsync({ nickname: 'Han' });
            const guest = harness.createClient({ nickname: '  Chewie   the Wookiee ' });
            expect((await guest.joinLobbyAsync(owner.lobbyId)).status).toBe(200);
            await guest.connectAsync();

            const names = owner.lobbyState.users.map((user) => user.username).sort();
            expect(names).toEqual(['Chewie the Wookiee', 'Han']);
        });

        it('ignores a nickname that is too short, too long, has odd characters or is profane, and uses the derived name', async function () {
            const { harness } = contextRef;
            for (const nickname of ['H', 'x'.repeat(21), '<script>', 'fuck']) {
                const client = await harness.openLobbyAsync({ nickname });
                expect(client.lobbyState.users[0].username).toBe(AnonymousUser.usernameForId(client.id));
            }
        });

        it('refuses a player whose nickname someone in the lobby already uses, ignoring case', async function () {
            const { harness } = contextRef;
            const owner = await harness.openLobbyAsync({ nickname: 'Leia' });
            const guest = harness.createClient({ nickname: 'leia' });

            const response = await guest.joinLobbyAsync(owner.lobbyId);

            expect(response.status).toBe(400);
            expect(response.body.message).toBe('Someone in this lobby is already called leia. Pick another nickname.');
        });

        it('refuses the same nickname when the player arrives by the lobby\'s invite link', async function () {
            const { harness } = contextRef;
            const owner = await harness.openLobbyAsync({ nickname: 'Lando' });
            const guest = harness.createClient({ nickname: 'Lando' });

            await guest.attemptConnectAsync({ lobbyId: owner.lobbyId });

            // the handshake succeeds, then the server refuses the lobby and disconnects
            expect(guest.isConnected).toBeFalse();
            expect(guest.connectionErrors).toEqual(['Someone in this lobby is already called Lando. Pick another nickname.']);
            expect(owner.lobbyState.users.length).toBe(1);
        });
    }, { config: { allowAnonymousNicknames: true } });

    serverIntegration(function (contextRef) {
        it('ignores nicknames on a server that does not allow them', async function () {
            const owner = await contextRef.harness.openLobbyAsync({ nickname: 'Han' });

            expect(owner.lobbyState.users[0].username).toBe(AnonymousUser.usernameForId(owner.id));
        });
    });
});
