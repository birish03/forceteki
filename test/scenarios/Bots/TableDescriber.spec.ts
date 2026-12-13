import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import { plainText } from '../../../server/game/bots/GameLogText';
import { describeTable, rulesText } from '../../../server/game/bots/llm/TableDescriber';

// Track L (LLM bots): the table as the model reads it, built only from what the bot may see
describe('Table describer', function () {
    integration(function (contextRef) {
        const describeFor = (player: { player: unknown }) => {
            const { game } = contextRef.context;
            return describeTable(new BotBoardView(game, player.player as BotBoardView['me']));
        };

        it('shows the bot its own hand but nothing hidden of anyone else: no hand, deck or resource of theirs', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['wampa', 'vanquish'], resources: 5, hasInitiative: true },
                player2: {
                    hand: ['superlaser-blast', 'atst'],
                    deck: ['avenger#hunting-star-destroyer', 'bossk#deadly-stalker'],
                    resources: ['echo-base-defender', 'gideon-hask#ruthless-loyalist', 'cartel-spacer'],
                },
                player3: { hand: ['restored-arc170'], discard: ['takedown'] },
            });
            const { context } = contextRef;

            const { text } = describeFor(context.player1);

            expect(text).toContain('Wampa');
            expect(text).toContain('Vanquish');
            for (const hidden of ['Superlaser Blast', 'AT-ST', 'Avenger', 'Bossk', 'Echo Base Defender', 'Gideon Hask', 'Cartel Spacer', 'Restored ARC-170']) {
                expect(text).not.toContain(hidden);
            }
            expect(text).toMatch(/P2 [^\n]*hand 2 cards/);
            expect(text).toMatch(/P2 [^\n]*resources 3 ready of 3/);
            expect(text).toMatch(/P3 [^\n]*discard 1/);

            // the same table from player2's seat shows player2's hand and not the bot's
            const fromPlayer2 = describeFor(context.player2).text;
            expect(fromPlayer2).toContain('Superlaser Blast');
            expect(fromPlayer2).not.toContain('Vanquish');
        });

        it('names the players by seat, marks the bot, and says who acts and who holds the counters', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true },
                player2: { base: { card: 'echo-base', damage: 7 } },
                player3: {},
                player4: {},
            });
            const { context } = contextRef;

            const { text, handles } = describeFor(context.player2);

            expect(text).toContain(`P2 ${context.player2.player.name} (YOU)`);
            expect(text).toMatch(/P2 [^\n]*base Echo Base \d+\/\d+ HP/);
            expect(text).toContain('Free for all.');
            expect(text).toContain(`Acting now: P1 ${context.player1.player.name}.`);
            expect(text).toContain(`(P1 ${context.player1.player.name} has the initiative)`);
            expect(text).toContain('Blast (open)');
            expect([...handles.players.keys()]).toEqual(['P1', 'P2', 'P3', 'P4']);
            expect(handles.players.get('P3')).toBe(context.player3.player);
        });

        it('says who leads on base HP, and who would win if the game ended now', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { base: { card: 'echo-base', damage: 9 }, hasInitiative: true },
                player2: { base: { card: 'echo-base', damage: 20 } },
                player3: { base: { card: 'echo-base', damage: 4 } },
            });
            const { context } = contextRef;
            const [hp1, hp2, hp3] = [context.player1, context.player2, context.player3].map((player) => player.player.base.remainingHp);

            expect(describeFor(context.player1).text).toContain(
                `Standing, most base HP first: P3 ${context.player3.player.name} ${hp3}, you ${hp1}, P2 ${context.player2.player.name} ${hp2}. ` +
                `If the game ended now, P3 ${context.player3.player.name} would win.`
            );
            expect(describeFor(context.player3).text).toContain('If the game ended now, you would win.');
        });

        it('says when nobody leads, and when a win would be shared', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { base: 'echo-base', hasInitiative: true },
                player2: { base: 'echo-base' },
                player3: { base: 'echo-base' },
            });
            const { context } = contextRef;

            expect(describeFor(context.player1).text).toContain(`Standing: every base is level at ${context.player1.player.base.remainingHp} HP, so nobody leads.`);

            context.player2.player.base.damage = 3;
            expect(describeFor(context.player1).text).toContain(`If the game ended now, you and P3 ${context.player3.player.name} would share the win.`);
        });

        it('describes each unit in play with a handle, its stats, damage, keywords, upgrades and card text', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true },
                player2: {
                    groundArena: [{ card: 'wampa', damage: 2, upgrades: ['shield', 'experience', 'experience'] }, 'coruscanti-spy'],
                    spaceArena: [{ card: 'alliance-xwing', exhausted: true }],
                },
                player3: {},
            });
            const { context } = contextRef;

            const { text, handles } = describeFor(context.player1);

            const wampaHandle = [...handles.cards].find(([, card]) => card === context.wampa)?.[0];
            expect(wampaHandle).toMatch(/^U\d+$/);
            expect(text).toContain(`${wampaHandle} P2 ${context.player2.player.name}'s Wampa — 6 power, 5 HP left (2 damage) · ready · Overwhelm · upgrades: Shield, Experience ×2`);
            expect(text).toMatch(/Coruscanti Spy — 0 power, 2 HP left · ready · Raid 2\n\s+Raid 2 \(This unit gets \+2\/\+0 while attacking\.\) \/ When Played: Heal 2 damage from each of any number of bases\./);
            expect(text).toMatch(/Space arena:\n\s+U\d+ P2 [^\n]*Alliance X-Wing — 2 power, 3 HP left · exhausted/);
        });

        it('shows leaders on their leader side, and a deployed leader among the units with its unit side', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'count-dooku#offering-aid',
                    secondLeader: { card: 'maul#collective-ambition', deployed: true },
                    hasInitiative: true,
                },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            const { text, handles } = describeFor(context.player1);

            const dooku = context.player1.player.getAllDeckLeaders().find((leader) => leader.title === 'Count Dooku');
            expect(text).toMatch(/L\d+ leader Count Dooku, Offering Aid \(ready\)\n +Action \[Exhaust\]: Choose 2 players\./);
            expect(text).toContain('Deployed as a unit: Restore 2');
            expect(text).toContain('leader Maul, Collective Ambition: deployed (in play below)');
            expect(text).toMatch(/U\d+ P1 [^\n]*'s Maul, Collective Ambition — [^\n]*leader unit/);
            expect([...handles.cards.values()]).toContain(dooku);
            expect(rulesText(dooku)).toContain('Epic Action: If you control 7 or more resources, deploy this leader.');
        });

        it('lists the bot\'s hand with what each card costs it, and the end of the chat', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['coruscanti-spy', 'take-action'], hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            context.game.chat(context.player2.player.id, 'Bot, leave my base alone and I leave yours. Deal?');

            const { text, handles } = describeFor(context.player1);

            expect(text).toMatch(/H1 Coruscanti Spy — ground unit, 0 power, 2 HP, costs (you )?\d+[^\n]*\n +Raid 2/);
            expect(text).toMatch(/H2 Take Action — event, costs (you )?\d+[^\n]*\n +This event costs 1 resource less/);
            expect(handles.cards.get('H1')).toBe(context.coruscantiSpy);
            expect(text).toContain(`TABLE CHAT (oldest first)\n  ${context.player2.player.name}: Bot, leave my base alone and I leave yours. Deal?`);
        });

        it('keeps a card\'s separate printed lines apart, and leaves out the card data\'s markup', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'savage-opress#you-must-have-your-revenge',
                    hand: ['manufactured-soldiers', 'separatist-council#quarrelsome-holdouts', 'always-two', 'alexsandr-kallus#with-new-purpose'],
                    hasInitiative: true,
                },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            expect(rulesText(context.manufacturedSoldiers)).toBe('Choose one: Create 2 Clone Trooper tokens. / Create 3 Battle Droid tokens.');
            expect(rulesText(context.separatistCouncil)).toBe('When Played/On Attack: Choose one: Create a Battle Droid token. / Give 2 Experience tokens to a Battle Droid token.');
            expect(rulesText(context.savageOpress)).toContain('Overwhelm / Each other friendly unit gains Overwhelm.');
            expect(rulesText(context.alwaysTwo)).toContain('Choose 2 friendly unique Sith units.');
            expect(rulesText(context.alexsandrKallus)).toContain('each other friendly unique unit gains Raid 2. / When Played:');
        });

        it('reads the client\'s icon tokens in the game log as words', function () {
            expect(plainText('gives {keyword:sentinel} and {keyword:restore:2}, pays {resource:1} or {resource:3} for a {trait:bounty-hunter} :villainy: unit'))
                .toBe('gives Sentinel and Restore 2, pays 1 resource or 3 resources for a Bounty Hunter Villainy unit');
        });
    });
});
