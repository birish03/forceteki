import { Aspect } from '../core/Constants';
import type { Game } from '../core/Game';

/**
 * A game's log (its chat without the players' own messages) as plain text, one line a message: for reading what bots did
 * in a self-play game. A card or player in a message reads as its name.
 */
export function gameLogLines(game: Game): string[] {
    return game.gameChat.getGameLogMessages().map((entry) => {
        const message = entry.message;
        const content = message instanceof Object && 'alert' in message ? message.alert.message : message;
        return plainText(textOf(content));
    });
}

/** A chat message may be of any length: a model reads this much of it, so that one can't push the table out of its sight */
const MAX_CHAT_LINE_READ = 300;

/** A chat message as a model reads it: on one line, and not longer than anyone needs */
export function readableChatText(text: string): string {
    const oneLine = text.replace(/\s+/g, ' ').trim();
    return oneLine.length > MAX_CHAT_LINE_READ ? `${oneLine.slice(0, MAX_CHAT_LINE_READ)}…` : oneLine;
}

/**
 * The players' own chat messages as plain text, one line a message: `Name: message`. Every player at the table sees
 * these, so a bot may read them (the LLM bots, Track L).
 */
export function chatLines(game: Game): string[] {
    return game.gameChat.getPlayerChatMessages().map((entry) => {
        const [sender, ...message] = Array.isArray(entry.message) ? entry.message : [entry.message];
        return `${textOf(sender)}: ${readableChatText(textOf(message))}`;
    });
}

const aspectToken = new RegExp(`:(${Object.values(Aspect).join('|')}):`, 'g');

/**
 * Text as a person reads it, with the tokens the client draws as icons (TextHelper's `{keyword:restore:2}`,
 * `{resource:2}`, `{trait:bounty-hunter}`, `:villainy:`) put back into words
 */
export function plainText(text: string): string {
    return text
        .replace(/\{keyword:([a-z-]+)(?::(\d+))?\}/g, (_token, keyword: string, amount?: string) => `${titleCase(keyword)}${amount ? ` ${amount}` : ''}`)
        .replace(/\{resource:(\d+)\}/g, (_token, amount: string) => `${amount} resource${amount === '1' ? '' : 's'}`)
        .replace(/\{trait:([a-z-]+)\}/g, (_token, trait: string) => titleCase(trait))
        .replace(aspectToken, (_token, aspect: string) => titleCase(aspect));
}

function titleCase(name: string): string {
    const words = name.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1));
    return words.join(' ');
}

function textOf(item: unknown): string {
    if (Array.isArray(item)) {
        return item.map(textOf).join('');
    }
    if (item instanceof Object) {
        if ('name' in item && typeof item.name === 'string') {
            return item.name;
        }
        if ('label' in item && typeof item.label === 'string') {
            return item.label;
        }
        if ('message' in item) {
            return textOf(item.message);
        }
        return '';
    }
    return item == null ? '' : String(item);
}
