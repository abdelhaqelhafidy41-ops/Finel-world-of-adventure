const NETWORK_FAILURE_COOLDOWN_MS = 20000;

export class AIConnectionManager {
  private lastOfflineFailureAtMs = 0;
  private consecutiveNetworkFailures = 0;
  private listenerAttached = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.listenerAttached) {
      this.listenerAttached = true;
      window.addEventListener('online', () => {
        this.resetFailureState();
      });
    }
  }

  public isNavigatorOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  public isInOfflineCooldown(nowMs = Date.now()): boolean {
    if (this.isNavigatorOffline()) return true;
    if (this.consecutiveNetworkFailures === 0) return false;
    return nowMs - this.lastOfflineFailureAtMs < NETWORK_FAILURE_COOLDOWN_MS;
  }

  public recordSuccess(): void {
    this.consecutiveNetworkFailures = 0;
    this.lastOfflineFailureAtMs = 0;
  }

  public recordNetworkFailure(nowMs = Date.now()): void {
    this.consecutiveNetworkFailures += 1;
    this.lastOfflineFailureAtMs = nowMs;
  }

  public resetFailureState(): void {
    this.consecutiveNetworkFailures = 0;
    this.lastOfflineFailureAtMs = 0;
  }
}
