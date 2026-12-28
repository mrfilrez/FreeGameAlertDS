import type { Locale, SteamRegion } from '../types/settings.js';
import { getLogger } from '../utils/logger.js';
import type { AggregationResult, DealAggregator } from './dealAggregator.js';
import type { NotificationResult, Notifier } from './notifier.js';

export interface CycleReport {
  startedAt: string;
  finishedAt: string;
  aggregation: AggregationResult;
  notification: NotificationResult;
}

export class PollingScheduler {
  private readonly log = getLogger();
  private timer: NodeJS.Timeout | null = null;
  private startupTimer: NodeJS.Timeout | null = null;
  private isRunning = false;
  public lastCycle: CycleReport | null = null;
  public readonly intervalMinutes: number;

  constructor(
    private readonly aggregator: DealAggregator,
    private readonly notifier: Notifier,
    private readonly options: {
      intervalMinutes: number;
      locale: Locale;
      steamRegion: SteamRegion;
      itadApiKey?: string;
    },
  ) {
    this.intervalMinutes = options.intervalMinutes;
  }

  start(): void {
    if (this.timer) return;
    const intervalMs = this.intervalMinutes * 60 * 1000;
    this.log.info(
      { intervalMinutes: this.intervalMinutes },
      'Starting polling scheduler',
    );

    // Run first scan shortly after bot is ready.
    this.startupTimer = setTimeout(() => {
      void this.runNow().catch((err) => {
        this.log.error({ err: String(err) }, 'Initial polling cycle failed');
      });
    }, 5_000);

    this.timer = setInterval(() => {
      void this.runNow().catch((err) => {
        this.log.error({ err: String(err) }, 'Scheduled polling cycle failed');
      });
    }, intervalMs);
  }

  stop(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.log.info('Polling scheduler stopped');
  }

  get running(): boolean {
    return this.isRunning;
  }

  async runNow(): Promise<CycleReport | null> {
    if (this.isRunning) {
      this.log.debug('Skipping poll cycle because a previous run is still active');
      return null;
    }

    this.isRunning = true;
    const startedAt = new Date().toISOString();
    try {
      const aggregation = await this.aggregator.run({
        locale: this.options.locale,
        steamRegion: this.options.steamRegion,
        itadApiKey: this.options.itadApiKey,
      });
      const notification = await this.notifier.dispatch(aggregation.deals);
      const finishedAt = new Date().toISOString();

      this.lastCycle = { startedAt, finishedAt, aggregation, notification };
      this.log.info(
        {
          raw: aggregation.rawCount,
          active: aggregation.deals.length,
          sent: notification.sent,
          failed: notification.failed,
        },
        'Polling cycle finished',
      );
      return this.lastCycle;
    } finally {
      this.isRunning = false;
    }
  }
}
