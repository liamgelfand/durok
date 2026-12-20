export interface SequenceOptions {
  /** How long each snapshot stays on screen before the next one may replace it, in milliseconds. 0 disables pacing. */
  stepMs: number;
  /** At most this many snapshots wait; when more arrive the oldest are skipped so the display catches up. */
  maxBacklog: number;
}

/**
 * Plays rapid state updates in order. The first update shows at once; later ones wait their turn, one per `stepMs`.
 * A long backlog drops the oldest waiting updates, so the display never lags far behind the server.
 */
export class SnapshotQueue<T> {
  private pending: T[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly show: (item: T) => void,
    private options: SequenceOptions,
  ) {}

  setOptions(options: SequenceOptions): void {
    this.options = options;
    if (options.stepMs <= 0) this.flush();
  }

  push(item: T): void {
    if (this.options.stepMs <= 0) return this.show(item);
    if (this.timer === null) return this.showAndHold(item);
    this.pending.push(item);
    const excess = this.pending.length - Math.max(1, this.options.maxBacklog);
    if (excess > 0) this.pending.splice(0, excess);
  }

  /** Shows the newest waiting update right away and clears the queue. */
  flush(): void {
    this.clearTimer();
    const latest = this.pending.pop();
    this.pending = [];
    if (latest !== undefined) this.show(latest);
  }

  /** Drops everything waiting and stops the timer. */
  dispose(): void {
    this.clearTimer();
    this.pending = [];
  }

  get size(): number {
    return this.pending.length;
  }

  private showAndHold(item: T): void {
    this.show(item);
    this.timer = setTimeout(() => {
      this.timer = null;
      const next = this.pending.shift();
      if (next !== undefined) this.showAndHold(next);
    }, this.options.stepMs);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
