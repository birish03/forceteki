import { boardCardArtCatalogue } from '../../helpers/CardArtFixtures';
import { captureState } from '../StateCapture';

describe('Render captures: board', function() {
    integration(function(contextRef) {
        it('a mirrored board in the action phase', async function () {
            // Both players have the same board, so one participant's view shows every card both as
            // theirs and as their opponent's. player1's cards show their best alternate art and
            // player2's their standard art, so each card is also seen both ways.
            const side = {
                hand: ['open-fire', 'resupply'],
                groundArena: [
                    { card: 'wampa', upgrades: ['experience', 'shield'], damage: 2 },
                    { card: 'battlefield-marine', exhausted: true },
                ],
                spaceArena: ['tieln-fighter'],
                leader: { card: 'leia-organa#alliance-general', deployed: true },
                base: { card: 'nevarro-city', damage: 7 },
                resources: { readyCount: 3, exhaustedCount: 3 },
            };
            await contextRef.setupTestAsync({
                phase: 'action',
                cardArtCatalogue: boardCardArtCatalogue,
                player1: { ...side, cardArt: 'best' },
                player2: side,
            });
            const { context } = contextRef;

            captureState(context.game, 'board', ['player1', 'spectator']);
        });
    });
});
