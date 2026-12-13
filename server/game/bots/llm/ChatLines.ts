import type { Player } from '../../core/Player';
import { userOrLobbyNameContainsProfanity } from '../../../utils/profanityFilter/ProfanityFilter';
import { MAX_CHAT_REPLY_LENGTH, WHOLE_TABLE } from './Prompts';
import type { ITableDescription } from './TableDescriber';

// Track L, L4: reading and writing chat lines. Whom a line is said to, when it names them, is settled here rather than by
// the model, and what the model writes is made fit to send.

/** What a player may be called in the chat */
export interface ISpeaker {
    playerId: string;

    /** In small letters, without signs or spaces: see {@link callNames} */
    names: readonly string[];
}

/** A name without case, signs and spaces, as {@link ISpeaker.names} and the words of a line are compared */
function bare(text: string): string {
    return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** What people may call a player: their name, its first word if long enough to tell, and any nicknames */
export function callNames(player: Player, nicknames: readonly string[] = []): string[] {
    const name = player.name.replace(/\s*\(bot\)\s*$/i, '');
    const firstWord = name.split(/\s+/)[0];
    return [...new Set([bare(name), bare(firstWord), ...nicknames])].filter((word) => word.length >= 2);
}

/** A player a chat line names */
export interface INamedPlayer {
    playerId: string;

    /** The line calls on them: "Ben, ...", "... @Ben" */
    isCalled: boolean;

    /** The line speaks of them to others, every time it names them: "Ben is winning" */
    isSpokenOf: boolean;
}

/** What follows the name of someone spoken of: "Ben is winning", "Ben's base", but not "Ben will you help me" */
const spokenOfPattern = /^(['’]s\b|\s+(and|or|is|isn['’]?t|are|has|hasn['’]?t|had|was|wasn['’]?t|will|won['’]?t|would|did|didn['’]?t|does|doesn['’]?t|should|needs|wants|keeps|leads|got|gets)\b(?!\s+(you|u|we|i|it|that|this|there)\b))/i;

/** Every player a line names, in the order it names them */
export function playersNamedIn(text: string, speakers: readonly ISpeaker[]): INamedPlayer[] {
    // a name may be split by its own signs ("K-2SO", "K 2SO"), so up to three parts of a line are read as one
    const parts = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({ word: match[0], start: match.index, end: match.index + match[0].length }));
    const named: INamedPlayer[] = [];
    for (let index = 0; index < parts.length; index++) {
        for (let length = Math.min(3, parts.length - index); length > 0; length--) {
            const slice = parts.slice(index, index + length);
            // only what stands close together is one name: "K-2SO", not words of a sentence
            const isOneName = slice.every((part, at) => at === 0 || part.start - slice[at - 1].end <= 1);
            const spoken = bare(slice.map((part) => part.word).join(''));
            const speaker = isOneName ? speakers.find(({ names }) => names.includes(spoken)) : undefined;
            if (!speaker) {
                continue;
            }
            const before = text.slice(0, slice[0].start);
            const after = text.slice(slice[slice.length - 1].end);
            const isSpokenOf = !before.endsWith('@') && spokenOfPattern.test(after);
            const isCalled =
                before.endsWith('@') ||
                (!isSpokenOf && (/^[^\p{L}\p{N}]*((hey|hi|yo|ok|okay|so|no|yes|yeah|hello|listen|look|well|alright|thanks|sorry|please)[^\p{L}\p{N}]+)*$/iu).test(before)) ||
                // at the end of what is said, after a comma: "deal, Ben?"
                ((/,\s*@?$/).test(before) && (/^(\s*\(bot\))?\s*([?!.,:]|$)/i).test(after));
            const known = named.find(({ playerId }) => playerId === speaker.playerId);
            if (known) {
                known.isCalled ||= isCalled;
                known.isSpokenOf &&= isSpokenOf;
            } else {
                named.push({ playerId: speaker.playerId, isCalled, isSpokenOf });
            }
            index += length - 1;
            break;
        }
    }
    return named;
}

/**
 * Whom a line is said to, as far as its words tell: the player it calls on, or the only other player it names, unless it
 * speaks of them to the others. Null when it names nobody, or several without calling on one.
 */
export function addresseeOf(text: string, speakers: readonly ISpeaker[]): string | null {
    const named = playersNamedIn(text, speakers);
    const called = named.filter(({ isCalled }) => isCalled);
    if (called.length > 0) {
        return called[0].playerId;
    }
    return named.length === 1 && !named[0].isSpokenOf ? named[0].playerId : null;
}

/** Makes a line the model wrote fit to send: null when there is nothing left to say, or it isn't fit to be said */
export function cleanChatLine(line: string, table: ITableDescription, ownName: string): string | null {
    const { players, cards } = table.handles;
    let text = line
        .replace(/\s+/g, ' ')
        // the client would draw these as icons
        .replace(/[{}<>]/g, '')
        .trim();

    // a model may write its name before its line, as the chat it read shows them, and put the line in quotes
    const ownPrefix = new RegExp(`^["'“]?\\s*${escapeRegExp(ownName)}(\\s*\\(bot\\))?\\s*:\\s*`, 'i');
    text = text.replace(ownPrefix, '').replace(/^["“](.*)["”]$/, '$1')
        .trim();

    // nobody else sees the handles: "P2 Alice" and "P2" are Alice, "U3 Rey" and "U3" are Rey. But "L3-37" is no leader
    text = text.replace(/\b(?:P\d|[ULH]\d{1,2})\b(?!-\d)(?:[’']s)?/g, (handle, at: number, whole: string) => {
        const owns = (/[’']s$/).test(handle);
        const key = handle.replace(/[’']s$/, '');
        if (key.startsWith('H') && cards.has(key)) {
            return 'a card in my hand';
        }
        const name = players.get(key)?.name ?? cards.get(key)?.title;
        if (!name) {
            return handle;
        }
        const rest = whole.slice(at + handle.length).trimStart();
        if (!rest.startsWith(name) && [...players.values()].some((player) => player.name.startsWith(`${key}-`))) {
            // short for someone at the table: L3 for L3-37
            return handle;
        }
        return !owns && rest.startsWith(name) ? '' : `${name}${owns ? '\'s' : ''}`;
    });
    // "Alice: you are in my way" would read as if Alice had said it
    const addressed = [...players.values()].map(({ name }) => name).find((name) => text.startsWith(`${name}:`));
    if (addressed) {
        text = `${addressed}. ${text.slice(addressed.length + 1).trimStart()}`;
    }
    for (const title of secretTitles(table)) {
        text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:my|the|a|an)\\s+)?${escapeRegExp(title)}(?![\\p{L}\\p{N}])`, 'giu'), 'a card in my hand');
    }
    // what is in its deck is for nobody to know, and a card nobody has seen is no use to talk about: that sentence goes
    text = text.split(/(?<=[.!?…])\s+/).filter((sentence) => unseenCardIn(sentence, table) === null)
        .join(' ');
    text = text.replace(/(?<=^|[.!?]\s)a(?= card in my hand)/g, 'A')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+([,.!?;:])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();

    if (text.length > MAX_CHAT_REPLY_LENGTH) {
        text = shorten(text, MAX_CHAT_REPLY_LENGTH);
    }
    return (/[\p{L}\p{N}]/u).test(text) && !userOrLobbyNameContainsProfanity(text) ? text : null;
}

/** The names of the cards only the bot knows of: those in its hand, unless one of that name is on the table too */
function secretTitles({ handles }: ITableDescription): string[] {
    const titles = (inHand: boolean) => [...handles.cards].filter(([handle]) => handle.startsWith('H') === inHand).map(([, card]) => card.title);
    const onTable = new Set(titles(false));
    return [...new Set(titles(true))].filter((title) => !onTable.has(title));
}

/** A card a line names that is in the bot's own deck and that nobody at the table has seen: null when it names none */
export function unseenCardIn(text: string, table: ITableDescription): string | null {
    // by its exact title: many are everyday words without their capitals
    return table.unseenTitles.find((title) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(title)}(?![\\p{L}\\p{N}])`, 'u').test(text)) ?? null;
}

/** "until the end of round 4", "through round 4", "until round 4 is over": not "until round 4", which may mean up to it */
const roundNamedPattern = /\b(?:end\s+of|through|thru)\s+(?:round|rd)\s*(\d{1,2})\b|\b(?:round|rd)\s*(\d{1,2})\s+(?:ends|is\s+over)\b/i;

/** The round a line says a deal should last to the end of, if it gives its number */
export function lastRoundNamedIn(text: string): number | null {
    const match = roundNamedPattern.exec(text);
    return match ? Number(match[1] ?? match[2]) : null;
}

/** Cuts a line at the end of a sentence if that leaves enough of it, else at a word */
function shorten(text: string, length: number): string {
    const cut = text.slice(0, length);
    const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (sentenceEnd >= length / 2) {
        return cut.slice(0, sentenceEnd + 1);
    }
    return `${cut.slice(0, cut.lastIndexOf(' ', length - 1)).replace(/[,;:\s]+$/, '')}…`;
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The handle of whom a line is said to, for the model: a player's, or the whole table's */
export function handleOfAddressee(playerId: string | null, table: ITableDescription): string {
    return [...table.handles.players].find(([, player]) => player.id === playerId)?.[0] ?? WHOLE_TABLE;
}

const yes = /\b(agreed|accepted|agreement confirmed|i accept|it'?s a deal|you have a deal|we have a deal)\b/i;
const condition = /\b(if|unless|provided|but|only|instead|in return|in exchange|once)\b/i;

/** Whether a line says yes to what someone offered, with no condition of its own */
export function saysYesOutright(text: string): boolean {
    return yes.test(text) && !condition.test(text) && !text.includes('?');
}

/** The first words of a line, by which a model that repeats itself knows it again */
export function openingOf(text: string): string {
    return text.split(/\s+/).slice(0, 4)
        .join(' ');
}

/** Whether the speaker promises something of their own in a line */
export function promisesSomething(text: string): boolean {
    return (/\bI(['’]ll| will| won['’]t| shall| promise)\b/i).test(text);
}
