import pino from 'pino';

let currentLogger: pino.Logger | null = null;

export function createLogger(level = process.env.LOG_LEVEL ?? 'info'): pino.Logger {
  return pino({
    level,
    base: { service: 'FreeGameAlertDS' },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export function getLogger(): pino.Logger {
  if (!currentLogger) {
    currentLogger = createLogger();
  }
  return currentLogger;
}

export function setLoggerLevel(level: string): void {
  currentLogger = createLogger(level);
}
