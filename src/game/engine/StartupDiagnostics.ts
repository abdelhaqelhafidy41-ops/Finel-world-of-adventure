export type SubsystemStatus = 'INITIALIZING' | 'READY' | 'PARTIAL' | 'PENDING' | 'FAILED';

export type GameLoopStatus = 'RUNNING' | 'STOPPED';

export type WorldLoadSourceAction = 'new_world' | 'load_slot' | 'multiplayer';

export type StartupModMode = 'vanilla' | 'modded' | 'safe_no_mods' | 'multiplayer';

export type CheckpointPhase = 'START' | 'SUCCESS' | 'FAILURE' | 'TIMEOUT';

export type DirectRenderDiagnosticMode = 'A' | 'B' | 'C' | 'D';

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
  actualRenderCalls: number;
  drawCalls: number;
  webglContextValid: boolean;
  contextsCreated: number;
  platformLabel: string;
  viewportWidth: number;
  viewportHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  canvasInternalWidth: number;
  canvasInternalHeight: number;
  drawingBufferWidth: number;
  drawingBufferHeight: number;
  rendererWidth: number;
  rendererHeight: number;
  devicePixelRatio: number;
  effectivePixelRatio: number;
  cameraAspect: number;
  sceneChildrenCount: number;
  visibleObjectsCount: number;
  visibleTerrainCount: number;
  loadedChunksCount: number;
  worldRootAttached: boolean;
  initialChunkAttached: boolean;
  cameraPosition: { x: number; y: number; z: number } | null;
  cameraTarget: { x: number; y: number; z: number } | null;
  rafRunning: boolean;
  lastRenderTimestampMs: number | null;
  mainRenderTargetLabel: string;
  postProcessingActive: boolean;
  postProcessingMode: string;
  postProcessingBypassReason: string | null;
  viewportStateLabel: string;
  scissorTestActive: boolean;
  scissorBoxLabel: string;
  finalRenderPath: string;
  renderDiagMode: DirectRenderDiagnosticMode;
  canvasConnected: boolean;
  canvasVisible: boolean;
  canvasOccludedBy: string | null;
  lastWebGLError: string | null;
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
    actualRenderCalls: 0,
    drawCalls: 0,
    webglContextValid: false,
    contextsCreated: 0,
    platformLabel: 'Web Browser',
    viewportWidth: 0,
    viewportHeight: 0,
    canvasWidth: 0,
    canvasHeight: 0,
    canvasInternalWidth: 0,
    canvasInternalHeight: 0,
    drawingBufferWidth: 0,
    drawingBufferHeight: 0,
    rendererWidth: 0,
    rendererHeight: 0,
    devicePixelRatio: 1,
    effectivePixelRatio: 1,
    cameraAspect: 1,
    sceneChildrenCount: 0,
    visibleObjectsCount: 0,
    visibleTerrainCount: 0,
    loadedChunksCount: 0,
    worldRootAttached: false,
    initialChunkAttached: false,
    cameraPosition: null,
    cameraTarget: null,
    rafRunning: false,
    lastRenderTimestampMs: null,
    mainRenderTargetLabel: 'screen',
    postProcessingActive: false,
    postProcessingMode: 'direct',
    postProcessingBypassReason: null,
    viewportStateLabel: '0,0,0,0',
    scissorTestActive: false,
    scissorBoxLabel: '0,0,0,0',
    finalRenderPath: 'Mode A: Direct -> Screen',
    renderDiagMode: 'A',
    canvasConnected: false,
    canvasVisible: false,
    canvasOccludedBy: null,
    lastWebGLError: null,
    lastStep: active ? 'Starting world initialization...' : 'Idle (Main Menu)',
    lastError: null,
    webglContextLost: false,
    postProcessingBypassed: false,
    modsMode,
    worldLoadFailed: null,
    checkpoints: [],
  };
}
