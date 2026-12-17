import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsRepository } from '../electron/storage/settings-repository';

describe('SettingsRepository Groq settings', () => {
  let directory = '';

  afterEach(() => {
    if (directory) {
      fs.rmSync(directory, { recursive: true, force: true });
      directory = '';
    }
  });

  it('persists the selected Groq provider and model', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'clicky-groq-settings-'));
    const settings = new SettingsRepository(directory);

    expect(settings.get().groqModel).toBe('qwen/qwen3.8-27b');
    settings.update({ visionProvider: 'groq' });

    const reloaded = new SettingsRepository(directory).get();
    expect(reloaded.visionProvider).toBe('groq');
    expect(reloaded.groqModel).toBe('qwen/qwen3.8-27b');
  });
});
