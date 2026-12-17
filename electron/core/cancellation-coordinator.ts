export class CancellationCoordinator {
  private currentController: AbortController | null = null;
  private currentSessionId: string | null = null;
  private cleanups: Array<() => Promise<void> | void> = [];

  startSession(sessionId: string): AbortSignal {
    this.cancelActive('superseded_by_new_session');
    const controller = new AbortController();
    this.currentController = controller;
    this.currentSessionId = sessionId;
    this.cleanups = [];
    return controller.signal;
  }

  registerCleanup(fn: () => Promise<void> | void): void {
    this.cleanups.push(fn);
  }

  getActiveSessionId(): string | null {
    return this.currentSessionId;
  }

  isActive(sessionId: string): boolean {
    return this.currentSessionId === sessionId && !(this.currentController?.signal.aborted ?? true);
  }

  async cancelActive(reason = 'user_cancelled'): Promise<void> {
    if (this.currentController && !this.currentController.signal.aborted) {
      this.currentController.abort(reason);
    }
    const toRun = [...this.cleanups];
    this.cleanups = [];
    for (const fn of toRun) {
      try {
        await fn();
      } catch {
        // Best-effort cleanup
      }
    }
  }

  clearIfMatch(sessionId: string): void {
    if (this.currentSessionId === sessionId) {
      this.currentController = null;
      this.currentSessionId = null;
      this.cleanups = [];
    }
  }
}
