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
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'doom-groq-settings-'));
    const settings = new SettingsRepository(directory);

    expect(settings.get().visionProvider).toBe('groq');
    expect(settings.get().groqModel).toBe('qwen/qwen3.8-27b');
    settings.update({ visionProvider: 'groq' });

    const reloaded = new SettingsRepository(directory).get();
    expect(reloaded.visionProvider).toBe('groq');
    expect(reloaded.groqModel).toBe('qwen/qwen3.8-27b');
  });

  it('migrates the previous OpenAI default to Groq once', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'doom-groq-migration-'));
    fs.writeFileSync(
      path.join(directory, 'settings.json'),
      JSON.stringify({ schemaVersion: 1, settings: { visionProvider: 'openai' } }),
    );

    const settings = new SettingsRepository(directory);

    expect(settings.get().visionProvider).toBe('groq');
    expect(new SettingsRepository(directory).get().visionProvider).toBe('groq');
  });

  it('preserves an OpenAI choice saved with the current settings version', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'doom-openai-settings-'));
    fs.writeFileSync(
      path.join(directory, 'settings.json'),
      JSON.stringify({ schemaVersion: 2, settings: { visionProvider: 'openai' } }),
    );

    expect(new SettingsRepository(directory).get().visionProvider).toBe('openai');
  });
});
