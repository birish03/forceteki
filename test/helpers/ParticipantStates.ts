import type { Game } from '../../server/game/core/Game';

/**
 * What each participant would be sent now (`game.getState`). The action window opens anew after a simulation, as after
 * an undo, so its prompt has a new uuid: that is the one difference allowed, and it is named the same way in every state.
 */
export function participantStatesNow(game: Game, participantIds: string[]): unknown[] {
    const windowUuid: string = game.currentActionWindow.uuid;
    return participantIds.map((id) => {
        const json = JSON.stringify(game.getState(id));
        return JSON.parse(json.split(windowUuid).join('<action window>'));
    });
}

/**
 * Every participant's state, after bringing their chat and animations up to date (reading a state moves them on), so
 * that a later read can be compared with it
 */
export function settledParticipantStates(game: Game, participantIds: string[]): unknown[] {
    participantStatesNow(game, participantIds);
    return participantStatesNow(game, participantIds);
}
