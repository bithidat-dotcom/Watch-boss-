import type { MapMode } from './netTypes';

/**
 * Explicit top-level state machine for Aura Boyes.
 * Guarantees that the LobbyState NEVER loads, instantiates, or runs any 3D/2D map.
 */
export type GameLifecyclePhase =
  | 'LobbyState'
  | 'ServerConnectAndAssetLoadState'
  | 'MatchLoadingComplete'
  | 'GameplayHUDState'
  | 'MatchEndedState';

export type LoadingStage =
  | 'connecting_server'
  | 'loading_assets'
  | 'syncing_state'
  | 'initializing_world'
  | 'ready';

export interface LoadingSnapshot {
  phase: GameLifecyclePhase;
  mode: MapMode;
  stage: LoadingStage;
  statusText: string;
  progress: number; // 0..100 integer
  slowConnection: boolean;
  error: string | null;
  startedAt: number;
  elapsedMs: number;
}

export interface LifecycleHandlers {
  onStateChange: (snap: LoadingSnapshot) => void;
  /** Runs cleanup/disposal whenever exiting Gameplay or canceling a load. */
  onDisposeWorld: () => void;
}

export const SLOW_CONNECTION_MS = 10_000;
export const DEFAULT_LOAD_TIMEOUT_MS = 45_000;

export const STAGE_MESSAGES: Record<LoadingStage, string> = {
  connecting_server: 'Connecting to game server...',
  loading_assets: 'Loading map assets...',
  syncing_state: 'Syncing roster & weapons...',
  initializing_world: 'Preparing battlefield...',
  ready: 'Match ready!',
};

/**
 * Coordinates clean, memory-safe transitions between:
 * LobbyState -> ServerConnectAndAssetLoadState -> MatchLoadingComplete -> GameplayHUDState -> MatchEndedState -> LobbyState
 */
export class MatchLifecycleController {
  private phase: GameLifecyclePhase = 'LobbyState';
  private mode: MapMode = 'islands_br';
  private stage: LoadingStage = 'connecting_server';
  private statusText = STAGE_MESSAGES.connecting_server;
  private progress = 0;
  private slowConnection = false;
  private error: string | null = null;
  private startedAt = 0;
  private abortCtrl: AbortController | null = null;
  private slowTimerId: number | null = null;
  private timeoutTimerId: number | null = null;
  private completeTimerId: number | null = null;
  private handlers: LifecycleHandlers;

  constructor(handlers: LifecycleHandlers) {
    this.handlers = handlers;
  }

  public getPhase(): GameLifecyclePhase {
    return this.phase;
  }

  public getAbortSignal(): AbortSignal | undefined {
    return this.abortCtrl?.signal;
  }

  public getSnapshot(): LoadingSnapshot {
    return {
      phase: this.phase,
      mode: this.mode,
      stage: this.stage,
      statusText: this.statusText,
      progress: Math.round(Math.max(0, Math.min(100, this.progress))),
      slowConnection: this.slowConnection,
      error: this.error,
      startedAt: this.startedAt,
      elapsedMs: this.startedAt ? Math.max(0, Date.now() - this.startedAt) : 0,
    };
  }

  private emit(): void {
    this.handlers.onStateChange(this.getSnapshot());
  }

  private clearTimers(): void {
    if (this.slowTimerId !== null) {
      window.clearTimeout(this.slowTimerId);
      this.slowTimerId = null;
    }
    if (this.timeoutTimerId !== null) {
      window.clearTimeout(this.timeoutTimerId);
      this.timeoutTimerId = null;
    }
    if (this.completeTimerId !== null) {
      window.clearTimeout(this.completeTimerId);
      this.completeTimerId = null;
    }
  }

  /**
   * Enter ServerConnectAndAssetLoadState.
   * Returns a fresh AbortController whose signal cancels pending fetches if the user hits Cancel.
   */
  public beginMatchLoad(mode: MapMode, timeoutMs = DEFAULT_LOAD_TIMEOUT_MS): AbortController {
    this.clearTimers();
    this.abortCtrl?.abort();
    this.abortCtrl = new AbortController();

    this.phase = 'ServerConnectAndAssetLoadState';
    this.mode = mode;
    this.stage = 'connecting_server';
    this.statusText = STAGE_MESSAGES.connecting_server;
    this.progress = 4;
    this.slowConnection = false;
    this.error = null;
    this.startedAt = Date.now();
    this.emit();

    this.slowTimerId = window.setTimeout(() => {
      if (this.phase === 'ServerConnectAndAssetLoadState' && !this.error) {
        this.slowConnection = true;
        this.emit();
      }
    }, SLOW_CONNECTION_MS);

    this.timeoutTimerId = window.setTimeout(() => {
      if (this.phase === 'ServerConnectAndAssetLoadState' && !this.error) {
        this.failLoad('Connection timed out while loading match assets. Check your network and retry.');
      }
    }, timeoutMs);

    return this.abortCtrl;
  }

  public updateProgress(stage: LoadingStage, progress: number, customText?: string): void {
    if (this.phase !== 'ServerConnectAndAssetLoadState') return;
    this.stage = stage;
    this.progress = Math.max(this.progress, Math.min(100, progress));
    this.statusText = customText || STAGE_MESSAGES[stage];
    this.emit();
  }

  public failLoad(message: string): void {
    if (this.phase !== 'ServerConnectAndAssetLoadState') return;
    this.clearTimers();
    this.abortCtrl?.abort();
    this.abortCtrl = null;
    this.error = message;
    this.statusText = message;
    // Dispose any partially-constructed 3D world to keep RAM clean on error.
    this.handlers.onDisposeWorld();
    this.emit();
  }

  /**
   * Transition from ServerConnectAndAssetLoadState -> MatchLoadingComplete -> GameplayHUDState.
   * Only called once BOTH server match readiness AND asset preload hit 100%.
   */
  public completeMatchLoad(onRevealHud?: () => void): void {
    if (this.phase !== 'ServerConnectAndAssetLoadState') return;
    this.clearTimers();
    this.phase = 'MatchLoadingComplete';
    this.stage = 'ready';
    this.progress = 100;
    this.statusText = STAGE_MESSAGES.ready;
    this.slowConnection = false;
    this.error = null;
    this.emit();

    this.completeTimerId = window.setTimeout(() => {
      this.completeTimerId = null;
      if (this.phase !== 'MatchLoadingComplete') return;
      this.phase = 'GameplayHUDState';
      this.emit();
      onRevealHud?.();
    }, 180);
  }

  public enterMatchEnded(): void {
    if (this.phase !== 'GameplayHUDState' && this.phase !== 'MatchLoadingComplete') return;
    this.clearTimers();
    this.phase = 'MatchEndedState';
    this.emit();
  }

  /**
   * Full disposal & return to LobbyState.
   * Aborts any in-flight loading, clears timers, and tears down the entire 3D world + canvas.
   */
  public returnToLobby(): void {
    this.clearTimers();
    this.abortCtrl?.abort();
    this.abortCtrl = null;
    this.handlers.onDisposeWorld();
    this.phase = 'LobbyState';
    this.stage = 'connecting_server';
    this.statusText = STAGE_MESSAGES.connecting_server;
    this.progress = 0;
    this.slowConnection = false;
    this.error = null;
    this.startedAt = 0;
    this.emit();
  }

  public dispose(): void {
    this.clearTimers();
    this.abortCtrl?.abort();
    this.abortCtrl = null;
    this.handlers.onDisposeWorld();
  }
}
