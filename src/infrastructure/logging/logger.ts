/**
 * Minimal structured logger.
 *
 * Forge captures anything written with `console.*` and shows it in
 * `forge logs`. Logging one JSON object per line keeps logs searchable.
 *
 * PRIVACY RULE: only log identifiers and numbers (error codes, HTTP status,
 * counts, durations, Jira numeric ids). Never log issue summaries, page
 * content, user names, emails, tokens or full API responses.
 */

type LogFields = Record<string, string | number | boolean | null | undefined>;

function write(level: 'info' | 'warn' | 'error', event: string, fields: LogFields = {}): void {
  const line = JSON.stringify({ level, event, ...fields });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (event: string, fields?: LogFields): void => write('info', event, fields),
  warn: (event: string, fields?: LogFields): void => write('warn', event, fields),
  error: (event: string, fields?: LogFields): void => write('error', event, fields),
};
