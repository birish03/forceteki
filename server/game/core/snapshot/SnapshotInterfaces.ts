import type { Card } from '../card/Card';
import type { ClaimCounterType, PhaseName, RollbackRoundEntryPoint, RollbackSetupEntryPoint, SnapshotType } from '../Constants';
import type { GameObjectId } from '../GameObjectUtils';
import type { Player } from '../Player';
import type { IRandomness } from '../Randomness';

export interface ISnapshotSettingsBase {
    type: SnapshotType;
}

export interface IActionSnapshotSettings extends ISnapshotSettingsBase {
    type: SnapshotType.Action;
    playerId: string;
}

export interface IManualSnapshotSettings extends ISnapshotSettingsBase {
    type: SnapshotType.Manual;
    playerId: string;
}

export interface IPhaseSnapshotSettings extends ISnapshotSettingsBase {
    type: SnapshotType.Phase;
    phaseName: PhaseName;
}

export interface IQuickSnapshotSettings extends ISnapshotSettingsBase {
    type: SnapshotType.Quick;
    playerId: string;
}

export type ISnapshotSettings = IActionSnapshotSettings | IPhaseSnapshotSettings | IManualSnapshotSettings | IQuickSnapshotSettings;

export interface IGetActionSnapshotSettings extends IActionSnapshotSettings {

    /**
     * Optional offset to indicate how far back in the action history to go.
     * 0 is beginning of player's current / most recent action, -1 is the most recent snapshot before that, etc.
     *
     * Defaults to 0 (most recent / current snapshot).
     */
    actionOffset?: number;
}

export interface IGetManualSnapshotSettings extends IManualSnapshotSettings {
    snapshotId: number;
}

export interface IGetPhaseSnapshotSettings extends IPhaseSnapshotSettings {

    /**
     * Optional offset to indicate how far back in the phase history to go.
     * 0 is beginning of current / most recent phase, -1 is the most recent snapshot before that, etc.
     *
     * Defaults to 0 (most recent / current snapshot).
     */
    phaseOffset?: number;
}

export type IGetSnapshotSettings = IGetActionSnapshotSettings | IGetManualSnapshotSettings | IGetPhaseSnapshotSettings | IQuickSnapshotSettings;

interface IRollbackResultBase {
    success: boolean;
}

export enum RollbackEntryPointType {
    Setup = 'setup',
    Round = 'round',
}

export interface IRollbackSetupEntryPoint {
    type: RollbackEntryPointType.Setup;
    entryPoint: RollbackSetupEntryPoint;
}

export interface IRollbackRoundEntryPoint {
    type: RollbackEntryPointType.Round;
    entryPoint: RollbackRoundEntryPoint;
}

interface IRollbackResultSuccess extends IRollbackResultBase {
    success: true;
    entryPoint: IRollbackSetupEntryPoint | IRollbackRoundEntryPoint;
    rolledPastGameEnd: boolean;
}

interface IRollbackResultFailure extends IRollbackResultBase {
    success: false;
}

export interface ICanRollBackResult {
    requiresConfirmation: boolean;
    isSameTimepoint?: boolean;
}

export type IRollbackResult = IRollbackResultSuccess | IRollbackResultFailure;

export interface ISnapshotProperties {
    roundNumber: number;
    actionNumber: number;
    currentPhase: PhaseName;
    snapshotId: number;
    requiresConfirmationToRollback: boolean;
    timepoint: SnapshotTimepoint;
    timepointNumber: number;
    nextSnapshotIsSamePlayer?: boolean;
}

export enum SnapshotTimepoint {
    StartOfPhase = 'startOfPhase',
    EndOfPhase = 'endOfPhase',
    Action = 'action',
    Mulligan = 'mulligan',
    SetupResource = 'setupResource',
    RegroupResource = 'regroupResource',
    RegroupReadyCards = 'regroupReadyCards',
}

export interface IGameSnapshot {
    id: number;
    lastGameObjectId: number;
    actionNumber: number;
    roundNumber: number;
    phase: PhaseName;
    timepoint: SnapshotTimepoint;
    timepointNumber: number;
    activePlayerId?: string;

    gameState: Buffer;
    states: Buffer;
    rngState: IRandomness['rngState'];

    requiresConfirmationToRollback: boolean;
    nextSnapshotIsSamePlayer?: boolean;
}

export interface IGameState {
    roundNumber: number;
    initialFirstPlayer: GameObjectId<Player> | null;
    initiativePlayer: GameObjectId<Player> | null;
    actionPhaseActivePlayer: GameObjectId<Player> | null;
    isInitiativeClaimed: boolean;

    /** Twin Suns: who claimed each counter this round, apart from the Initiative (see initiativePlayer) */
    counterClaimers: Partial<Record<ClaimCounterType, GameObjectId<Player>>>;
    allCards: GameObjectId<Card>[];
    actionNumber: number;
    lastGameEventId: number;
    readonly winnerNames: string[];
    currentPhase: PhaseName | null;
    actionPhasePassStreak: GameObjectId<Player>[] | null;

    /** Twin Suns: set once a player is eliminated; the game ends when the current phase ends (CR 12.7.1) */
    gameEndsAtEndOfPhase?: boolean;
    movedCards: GameObjectId<Card>[];
}

export enum QuickUndoAvailableState {
    NoSnapshotAvailable = 'noSnapshotAvailable',
    UndoRequestsBlocked = 'undoRequestsBlocked',
    FreeUndoAvailable = 'freeUndoAvailable',
    RequestUndoAvailable = 'requestUndoAvailable',
    WaitingForConfirmation = 'waitingForConfirmation',
}

/** How {@link Game.simulate} runs a simulation */
export interface ISimulationOptions {

    /**
     * The seed of the random generator during the simulation, which also shuffles every deck when it starts: a random
     * effect or a draw in the simulation doesn't show how the real one will turn out
     */
    seed: string;

    /**
     * The player the simulation is for: the hands they can't see (every other player's but a teammate's) are dealt again
     * from their own decks, the same number of cards each, so the simulation can't play a card nobody has seen
     */
    seenBy?: Player;
}

/** What a simulation came to (see `Game.simulate`) */
export interface ISimulationResult<T> {

    /** What the simulation returned, unless it threw */
    value?: T;

    /** What the simulation threw, or the first error the game reported while it ran (which no player or log saw) */
    error?: Error;

    /**
     * Whether the game is back where it was, at the same player's action window. If not, nothing more should be
     * simulated: the game has been put back as far as it could be, and the next answer should not depend on it.
     */
    restored: boolean;
}
