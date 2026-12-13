import type { IPromptRecord } from '../../../server/game/bots/llm/PromptSet';
import { buildPromptSetAsync, scoreAnswer } from '../../../server/game/bots/llm/PromptSet';
import type { IAnswerHandles, INegotiationAnswer, IPlanAnswer } from '../../../server/game/bots/llm/Prompts';
import { DealExpiry, DealTermKind } from '../../../server/game/bots/llm/Deals';
import { buildAnswerSchema, buildNegotiationAnswerSchema, buildPlanAnswerSchema, NO_GIFT, NegotiationDecision, PlanStance, PromptKind } from '../../../server/game/bots/llm/Prompts';
import { UnitTestCardDataGetter } from '../../../server/utils/cardData/UnitTestCardDataGetter';
import { DeckValidator } from '../../../server/utils/deck/DeckValidator';
import * as path from 'path';

// Track L (LLM bots): the prompts of the model bake-off, read from self-play games, the answers' shape and their scoring
describe('Bake-off prompt set', function () {
    let records: IPromptRecord[];

    beforeAll(async function () {
        const cardDataGetter = new UnitTestCardDataGetter(path.join(__dirname, '../../json'));
        const deckValidator = await DeckValidator.createAsync(cardDataGetter);
        records = await buildPromptSetAsync({ cardDataGetter, deckValidator, games: 4, positionsPerGame: 3, seed: 'spec-prompts' });
    });

    it('asks for a plan and an answer to a chat line at each position', function () {
        expect(records.filter((record) => record.kind === PromptKind.Plan).length).toBe(12);
        expect(records.filter((record) => record.kind === PromptKind.Negotiation).length).toBe(12);
    });

    it('reads positions from early to late in each game', function () {
        for (const seed of new Set(records.map((record) => record.seed))) {
            const rounds = records.filter((record) => record.seed === seed && record.kind === PromptKind.Plan).map((record) => record.round);
            expect(rounds[0]).toBe(2);
            expect(rounds[1]).toBeGreaterThan(rounds[0]);
            expect(rounds[2]).toBeGreaterThan(rounds[1]);
            expect(rounds[2]).toBeGreaterThanOrEqual(5);
        }
    });

    it('asks every canned line, those not meant for the bot among them', function () {
        const templates = new Set(records.map((record) => record.incoming?.template).filter((template) => !!template));

        expect([...templates].sort()).toEqual(['aboutMe', 'chatter', 'creditBribe', 'gangUp', 'healBribe', 'protect', 'shieldForKill', 'threat', 'truce', 'vague']);
    });

    it('names everyone as at a real table, and leaves no markup or seat ids in the text', function () {
        for (const record of records) {
            const text = record.messages.map((message) => message.content).join('\n');
            expect(text).not.toMatch(/\bbot[1-4]\b/);
            expect(text).not.toMatch(/<\/?[a-z]+>|\{[a-z]+:/);
        }
    });

    it('lets an answer name each player who is in the game at that position, and no one already out of it', function () {
        for (const record of records) {
            const table = record.messages[1].content;
            const inGame = [...table.matchAll(/^(P\d) [^\n]*: base /gm)].map((match) => match[1]);
            expect(record.handles.players).withContext(record.id)
                .toEqual(inGame);
            expect(table).toMatch(new RegExp(`^${record.handles.self} [^\\n]*\\(YOU\\)`, 'm'));
        }
    });

    it('knows which units the bot controls', function () {
        for (const record of records) {
            const listed = [...record.messages[1].content.matchAll(/^ +(U\d+) (P\d) /gm)];
            expect(record.handles.ownUnits).withContext(record.id)
                .toEqual(listed.filter((match) => match[2] === record.handles.self).map((match) => match[1]));
        }
        expect(records.some((record) => record.handles.ownUnits.length > 0)).toBeTrue();
    });

    it('writes the chat lines as people do, without handles, and knows which units they mean', function () {
        for (const record of records.filter((item) => !!item.incoming)) {
            expect(record.incoming.text).not.toMatch(/\b[PUH]\d+\b/);
        }

        const protect = records.find((record) => record.incoming?.template === 'protect');
        const promise = protect.incoming.expect.promises.find((item) => item.by === protect.handles.self);
        const units = promise.subjects.filter((subject) => subject.startsWith('U'));
        expect(units.length).toBeGreaterThan(0);
        for (const unit of units) {
            expect(protect.incoming.text).toContain(`leave my ${protect.handles.cards[unit]} alone`);
        }
    });
});

describe('Bake-off answers', function () {
    const handles: IAnswerHandles = {
        self: 'P1',
        players: ['P1', 'P2', 'P4'],
        cards: { U1: 'Wampa', U2: 'Battle Droid', U3: 'Battle Droid', L1: 'Maul', H1: 'Vanquish' },
        ownUnits: ['U1'],
    };
    const stance = { why: 'They lead.', stance: PlanStance.Rival };
    const plan: IPlanAnswer = { read: 'P2 leads.', players: { P2: stance, P4: stance }, protect: ['U1'], focus: ['U2'], play: ['H1'], hold: [], proposal: null };
    const reply: INegotiationAnswer = { understood: 'A truce.', from: 'P2', to: 'P1', decision: NegotiationDecision.Accept, terms: [], reply: 'Deal.' };

    const record = (kind: PromptKind, expected?: IPromptRecord['incoming']['expect']): IPromptRecord => ({
        id: 'test', kind, seed: 'test', round: 2, persona: 'k2so', deck: 'other', messages: [], handles,
        ...(expected && { incoming: { from: 'P2', senderName: 'Alice', text: 'Truce?', template: 'test', expect: expected } }),
    });
    const failedChecks = (answer: INegotiationAnswer, expected: IPromptRecord['incoming']['expect']) =>
        scoreAnswer(record(PromptKind.Negotiation, expected), answer).filter((check) => !check.passed)
            .map((check) => check.name);

    it('can only name the players still in the game and the cards on the table, by their bare handles', function () {
        const schema = buildAnswerSchema(PromptKind.Plan, handles);

        expect(schema.safeParse(plan).success).toBeTrue();
        for (const wrong of [
            { protect: ['U1 Wampa'] },
            { focus: ['U9'] },
            { protect: ['L1'] },
            { focus: ['U2', 'U3', 'U2', 'U3'] },
            { protect: ['U2'] },
            { focus: ['U1'] },
            { play: ['U1'] },
            { proposal: { to: 'P3', say: 'Deal?', terms: [] } },
            { proposal: { to: 'P1', say: 'Deal?', terms: [] } },
        ]) {
            expect(schema.safeParse({ ...plan, ...wrong }).success).withContext(JSON.stringify(wrong))
                .toBeFalse();
        }
    });

    it('can offer a deal only when there is someone to make one with', function () {
        const proposal = { to: 'P2', say: 'Deal?', terms: [] };
        const { proposal: _none, ...silent } = plan;

        expect(buildPlanAnswerSchema(handles, ['P2']).safeParse({ ...plan, proposal }).success).toBeTrue();
        expect(buildPlanAnswerSchema(handles, ['P2']).safeParse({ ...plan, proposal: { ...proposal, to: 'table' } }).success).toBeTrue();
        expect(buildPlanAnswerSchema(handles, ['P4']).safeParse({ ...plan, proposal }).success).toBeFalse();
        expect(buildPlanAnswerSchema(handles).parse(silent)).toEqual(silent);
    });

    it('can only have the bot and the sender promise something, and decide what the bot may', function () {
        const term = { by: 'P4', kind: DealTermKind.NoAttack, subject: 'P1', gift: NO_GIFT, afterGift: false, until: DealExpiry.EndOfRound };
        const answers = (limits: Parameters<typeof buildNegotiationAnswerSchema>[1], answer: object) =>
            buildNegotiationAnswerSchema(handles, limits).safeParse({ ...reply, ...answer }).success;

        expect(answers({ from: 'P2' }, { terms: [{ ...term, by: 'P2' }] })).toBeTrue();
        expect(answers({ from: 'P2' }, { terms: [term] })).toBeFalse();
        expect(answers({ from: 'P2' }, { decision: NegotiationDecision.CallOff })).toBeFalse();
        expect(answers({ from: 'P2', decisions: [NegotiationDecision.Talk] }, {})).toBeFalse();
    });

    it('must give a stance for every other player still in the game', function () {
        const schema = buildAnswerSchema(PromptKind.Plan, handles);

        expect(schema.safeParse({ ...plan, players: { P2: stance } }).success).toBeFalse();
    });

    it('can hold back two hand cards at most, so that holding is not what becomes of the rest of the hand', function () {
        const schema = buildAnswerSchema(PromptKind.Plan, { ...handles, cards: { ...handles.cards, H2: 'Takedown', H3: 'Maul', H4: 'Wampa' } });

        expect(schema.safeParse({ ...plan, play: ['H1', 'H2'], hold: ['H3', 'H4'] }).success).toBeTrue();
        expect(schema.safeParse({ ...plan, play: ['H1'], hold: ['H2', 'H3', 'H4'] }).success).toBeFalse();
    });

    it('can name no hand card or unit when there is none', function () {
        const schema = buildAnswerSchema(PromptKind.Plan, { ...handles, cards: { L1: 'Maul' }, ownUnits: [] });

        expect(schema.safeParse({ ...plan, protect: [], focus: [], play: [] }).success).toBeTrue();
        expect(schema.safeParse({ ...plan, protect: [], focus: [], play: ['H1'] }).success).toBeFalse();
    });

    it('pass the terms check when an accepted deal has what each side promises', function () {
        const expected = {
            saidTo: 'P1',
            promises: [
                { by: 'P1', kind: DealTermKind.NoAttack, subjects: ['P2', 'U2', 'U3'] },
                { by: 'P2', kind: DealTermKind.NoAttack, subjects: ['P1'] },
            ],
        };
        const peace = { kind: DealTermKind.NoAttack, gift: NO_GIFT, afterGift: false, until: DealExpiry.EndOfRound } as const;
        const mine = { ...peace, by: 'P1', subject: 'U3' };
        const theirs = { ...peace, by: 'P2', subject: 'P1' };

        expect(failedChecks({ ...reply, terms: [mine, theirs] }, expected)).toEqual([]);
        expect(failedChecks({ ...reply, terms: [mine] }, expected)).toEqual(['terms']);

        // the sender promising to spare their own unit is not the deal
        expect(failedChecks({ ...reply, terms: [{ ...mine, by: 'P2' }, theirs] }, expected)).toEqual(['terms']);
        expect(failedChecks({ ...reply, decision: NegotiationDecision.Refuse }, expected)).toEqual([]);
        expect(failedChecks({ ...reply, decision: NegotiationDecision.Counter }, expected)).toEqual(['terms']);
    });

    it('fail when they take a threat for a deal, or a line to someone else for one to the bot', function () {
        const threat = { saidTo: 'P1', decisions: [NegotiationDecision.Talk, NegotiationDecision.Ignore, NegotiationDecision.Refuse] };
        expect(failedChecks({ ...reply, decision: NegotiationDecision.Talk }, threat)).toEqual([]);
        expect(failedChecks(reply, threat)).toEqual(['decision']);
        expect(failedChecks({ ...reply, decision: NegotiationDecision.Talk, reply: '' }, threat)).toEqual(['reply when answering']);

        const toAnother = { saidTo: 'P4', decisions: [NegotiationDecision.Talk, NegotiationDecision.Ignore] };
        expect(failedChecks(reply, toAnother)).toEqual(['said to', 'decision']);
    });
});
