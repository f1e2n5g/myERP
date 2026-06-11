// M4.3: 結構化 log helper
// 統一 JSON 格式輸出,Workers Logpush 可直接吃
// 使用方式:log.info('scope', 'msg', { userId, requestId, ...extra })
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogFields {
  [key: string]: unknown;
}

function emit(level: LogLevel, scope: string, msg: string, fields?: LogFields): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    scope,
    msg,
    ...(fields ?? {}),
  };
  // 一行 JSON,Workers log 系統會自動 parse
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (scope: string, msg: string, fields?: LogFields) => emit('debug', scope, msg, fields),
  info: (scope: string, msg: string, fields?: LogFields) => emit('info', scope, msg, fields),
  warn: (scope: string, msg: string, fields?: LogFields) => emit('warn', scope, msg, fields),
  error: (scope: string, msg: string, fields?: LogFields) => emit('error', scope, msg, fields),
};
