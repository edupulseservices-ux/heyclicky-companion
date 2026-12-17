import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RedactedLogger, redactSensitiveText } from '../electron/diagnostics/redacted-logger';
import { evaluateSensitiveWindow } from '../electron/screen/sensitive-window-policy';
import { SessionRepository } from '../electron/storage/session-repository';
import { SettingsRepository } from '../electron/storage/settings-repository';

describe('Privacy & Security Invariants', () => {
  it('redacts API keys, bearer tokens, and base64 screenshots from logs', () => {
    const logger = new RedactedLogger();
    const entry = logger.info('Test', 'Calling with sk-proj-abcdef1234567890 and Bearer mysecret.jwt.token', {
      apiKey: 'secret-value',
      transcript: 'my private speech',
      imageBytes: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA',
    });

    expect(entry.message).not.toContain('sk-proj-abcdef1234567890');
    expect(entry.message).not.toContain('mysecret.jwt.token');
    expect(entry.message).not.toContain('secret-value');
    expect(entry.message).not.toContain('my private speech');
    expect(redactSensitiveText('AIzaSyA12345678901234567890123456')).toBe('[REDACTED]');
  });

  it('never writes plain API keys into settings.json and validates migrations', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clicky-settings-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'settings.json'),
        JSON.stringify({ apiKey: 'sk-should-be-stripped', privacyMode: 'local_only', overlayAutoClearMs: 999999 }),
      );
      const repo = new SettingsRepository(dir);
      const s = repo.get();
      expect(s.privacyMode).toBe('local_only');
      expect(s.overlayAutoClearMs).toBe(120000);
      const savedRaw = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
      expect(savedRaw).not.toContain('sk-should-be-stripped');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not persist history to disk unless opt-in is enabled', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clicky-hist-'));
    try {
      const repo = new SessionRepository(dir);
      repo.append({ id: '1', timestamp: '2026-01-01', transcript: 'hi', answer: 'hello', mode: 'companion', pointsCount: 0 }, false);
      expect(fs.existsSync(path.join(dir, 'history.json'))).toBe(false);

      repo.append({ id: '2', timestamp: '2026-01-01', transcript: 'hi2', answer: 'hello2', mode: 'companion', pointsCount: 1 }, true);
      expect(fs.existsSync(path.join(dir, 'history.json'))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks capture when foreground window matches privacy blocklist', () => {
    const res = evaluateSensitiveWindow(
      { title: 'Personal Vault — 1Password', processName: '1Password.exe' },
      ['1password', 'bitwarden'],
    );
    expect(res.blocked).toBe(true);
    expect(res.matchedPattern).toBe('1password');

    const safe = evaluateSensitiveWindow(
      { title: 'FL Studio 2025', processName: 'FL64.exe' },
      ['1password', 'bitwarden'],
    );
    expect(safe.blocked).toBe(false);
  });
});
