/** Dependency-free structured-ish logging. Swap for pino when it matters. */
type Fields = Record<string, unknown>;

const line = (level: string, msg: string, fields?: Fields): string => {
  const suffix = fields
    ? ' ' +
      Object.entries(fields)
        .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
        .join(' ')
    : '';
  return `[${new Date().toISOString()}] ${level} ${msg}${suffix}`;
};

export const log = {
  info: (msg: string, fields?: Fields) => console.log(line('INFO ', msg, fields)),
  warn: (msg: string, fields?: Fields) => console.warn(line('WARN ', msg, fields)),
  error: (msg: string, fields?: Fields) => console.error(line('ERROR', msg, fields)),
};
