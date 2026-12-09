import type { Game } from '../core/Game';

/**
 * A game's log (its chat without the players' own messages) as plain text, one line a message: for reading what bots did
 * in a self-play game. A card or player in a message reads as its name.
 */
export function gameLogLines(game: Game): string[] {
    return game.gameChat.getGameLogMessages().map((entry) => {
        const message = entry.message;
        const content = message instanceof Object && 'alert' in message ? message.alert.message : message;
        return textOf(content);
    });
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
