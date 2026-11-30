export type SubsystemStatus = 'INITIALIZING' | 'READY' | 'PARTIAL' | 'PENDING' | 'FAILED';

export type GameLoopStatus = 'RUNNING' | 'STOPPED';

export type WorldLoadSourceAction = 'new_world' | 'load_slot' | 'multiplayer';

export type StartupModMode = 'vanilla' | 'modded' | 'safe_no_mods' | 'multiplayer';

export type CheckpointPhase = 'START' | 'SUCCESS' | 'FAILURE' | 'TIMEOUT';

export interface InitializationCheckpoint {
  step: string;
  phase: CheckpointPhase;
  timestampMs: number;
  durationMs?: number;
  detail?: string;
}

export interface WorldLoadFailureInfo {
  failed: boolean;
  lastStep: string;
  failedOperation?: string;
  timedOut?: boolean;
  error: string;
  sourceAction: WorldLoadSourceAction | null;
  canSafeModeRetry: boolean;
}

export interface StartupDiagnosticsSnapshot {
  active: boolean;
  coreWorldReady: boolean;
  renderer: SubsystemStatus;
  scene: SubsystemStatus;
  camera: SubsystemStatus;
  world: SubsystemStatus;
  player: SubsystemStatus;
  chunks: SubsystemStatus;
  mods: SubsystemStatus;
  optionalNpcs: SubsystemStatus;
  optionalMods: SubsystemStatus;
  optionalLoadingLabel: string | null;
  pendingConditionalSpawns: number;
  gameLoop: GameLoopStatus;
  frameCount: number;
  lastStep: string;
  lastError: string | null;
  webglContextLost: boolean;
  postProcessingBypassed: boolean;
  modsMode: StartupModMode;
  worldLoadFailed: WorldLoadFailureInfo | null;
  checkpoints: InitializationCheckpoint[];
}

export function createInitialStartupDiagnostics(
  modsMode: StartupModMode = 'vanilla',
  active = false,
): StartupDiagnosticsSnapshot {
  return {
    active,
    coreWorldReady: false,
    renderer: 'INITIALIZING',
    scene: 'INITIALIZING',
    camera: 'INITIALIZING',
    world: 'INITIALIZING',
    player: 'INITIALIZING',
    chunks: 'INITIALIZING',
    mods: modsMode === 'vanilla' || modsMode === 'safe_no_mods' ? 'PENDING' : 'INITIALIZING',
    optionalNpcs: 'PENDING',
    optionalMods: modsMode === 'vanilla' || modsMode === 'safe_no_mods' ? 'READY' : 'PENDING',
    optionalLoadingLabel: null,
    pendingConditionalSpawns: 0,
    gameLoop: 'STOPPED',
    frameCount: 0,
    lastStep: active ? 'Starting world initialization...' : 'Idle (Main Menu)',
    lastError: null,
    webglContextLost: false,
    postProcessingBypassed: false,
    modsMode,
    worldLoadFailed: null,
    checkpoints: [],
  };
}
