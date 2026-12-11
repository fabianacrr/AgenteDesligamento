// Reconnect transport only; this policy never retries or dispatches messages.
export class Reconnection {
  private timer?: ReturnType<typeof setTimeout>;
  private stableTimer?: ReturnType<typeof setTimeout>;
  private eligible = false;
  private attempts = 0;
  constructor(
    private retry: () => Promise<void>,
    private report: (status: string) => void,
    private delays = [5000, 10000, 20000, 40000, 60000],
  ) {}
  reset() {
    this.stop();
    this.attempts = 0;
  }
  restoring() {
    this.reset();
    this.eligible = true;
  }
  stop(status?: string) {
    clearTimeout(this.timer);
    clearTimeout(this.stableTimer);
    this.timer = this.stableTimer = undefined;
    this.eligible = false;
    if (status) this.report(status);
  }
  connected() {
    clearTimeout(this.timer);
    clearTimeout(this.stableTimer);
    this.timer = undefined;
    this.eligible = true;
    this.report("conectado");
    // A flapping connection must not reset the limit on every brief connection.
    this.stableTimer = setTimeout(() => {
      this.attempts = 0;
    }, 60000);
    this.stableTimer.unref?.();
  }
  transient() {
    clearTimeout(this.stableTimer);
    if (!this.eligible || this.timer) return;
    if (this.attempts >= this.delays.length) {
      this.stop(
        "reconexão interrompida; clique em Conectar para tentar novamente",
      );
      return;
    }
    const delay = this.delays[this.attempts++];
    this.report(`reconectando (${this.attempts}/${this.delays.length})`);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.retry().catch(() => this.transient());
    }, delay);
    this.timer.unref?.();
  }
}
