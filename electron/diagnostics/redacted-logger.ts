import { LogEntry } from '../../shared/types';

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{12,}/g,
  /sk-ant-[A-Za-z0-9_-]{12,}/g,
  /AIza[A-Za-z0-9_-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /xi-api-key['":\s=]+[A-Za-z0-9_-]+/gi,
  /authorization['":\s=]+[A-Za-z0-9._-]+/gi,
  /data:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]{24,}/g,
];

export function redactSensitiveText(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out;
}

export function sanitizeLogMetadata(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const blockedKeys = new Set([
    'apikey',
    'api_key',
    'token',
    'secret',
    'authorization',
    'transcript',
    'image',
    'imagebytes',
    'base64',
    'base64data',
    'screenshot',
    'rawaudio',
  ]);
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lower = k.toLowerCase();
    if (blockedKeys.has(lower)) {
      clean[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      clean[k] = redactSensitiveText(v);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      clean[k] = v;
    } else {
      clean[k] = '[OBJECT]';
    }
  }
  return clean;
}

export class RedactedLogger {
  private entries: LogEntry[] = [];
  private readonly maxEntries: number;
  private listeners = new Set<(entry: LogEntry) => void>();

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  log(level: LogEntry['level'], component: string, message: string, meta?: Record<string, unknown>): LogEntry {
    const safeMessage = redactSensitiveText(message);
    const safeMeta = sanitizeLogMetadata(meta);
    const formatted = safeMeta ? `${safeMessage} ${JSON.stringify(safeMeta)}` : safeMessage;
    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      level,
      component,
      message: formatted,
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    for (const listener of this.listeners) {
      listener(entry);
    }
    return entry;
  }

  info(component: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log('info', component, message, meta);
  }

  warn(component: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log('warn', component, message, meta);
  }

  error(component: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log('error', component, message, meta);
  }

  getEntries(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
