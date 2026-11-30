export type SubsystemStatus = 'INITIALIZING' | 'READY' | 'FAILED';

export type GameLoopStatus = 'RUNNING' | 'STOPPED';

export type WorldLoadSourceAction = 'new_world' | 'load_slot' | 'multiplayer';

export type StartupModMode = 'vanilla' | 'modded' | 'safe_no_mods' | 'multiplayer';

export interface WorldLoadFailureInfo {
  failed: boolean;
  lastStep: string;
  error: string;
  sourceAction: WorldLoadSourceAction | null;
  canSafeModeRetry: boolean;
}

export interface StartupDiagnosticsSnapshot {
  active: boolean;
  renderer: SubsystemStatus;
  scene: SubsystemStatus;
  camera: SubsystemStatus;
  world: SubsystemStatus;
  player: SubsystemStatus;
  chunks: SubsystemStatus;
  mods: SubsystemStatus;
  gameLoop: GameLoopStatus;
  frameCount: number;
  lastStep: string;
  lastError: string | null;
  webglContextLost: boolean;
  postProcessingBypassed: boolean;
  modsMode: StartupModMode;
  worldLoadFailed: WorldLoadFailureInfo | null;
}

export function createInitialStartupDiagnostics(
  modsMode: StartupModMode = 'vanilla',
  active = false,
): StartupDiagnosticsSnapshot {
  return {
    active,
    renderer: 'INITIALIZING',
    scene: 'INITIALIZING',
    camera: 'INITIALIZING',
    world: 'INITIALIZING',
    player: 'INITIALIZING',
    chunks: 'INITIALIZING',
    mods: 'INITIALIZING',
    gameLoop: 'STOPPED',
    frameCount: 0,
    lastStep: active ? 'Starting world initialization...' : 'Idle (Main Menu)',
    lastError: null,
    webglContextLost: false,
    postProcessingBypassed: false,
    modsMode,
    worldLoadFailed: null,
  };
}
