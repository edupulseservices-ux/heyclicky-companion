import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SecretAvailability, SecretKeyName } from '../../shared/types';

const execFileAsync = promisify(execFile);

const ALL_SECRET_KEYS: SecretKeyName[] = [
  'openai_api_key',
  'anthropic_api_key',
  'gemini_api_key',
  'groq_api_key',
  'assemblyai_api_key',
  'elevenlabs_api_key',
];

export interface ISecretStore {
  getSecret(key: SecretKeyName): Promise<string | null>;
  setSecret(key: SecretKeyName, value: string): Promise<void>;
  deleteSecret(key: SecretKeyName): Promise<void>;
  getAvailability(): Promise<SecretAvailability>;
}

/**
 * Windows DPAPI-protected secret store using System.Security.Cryptography.ProtectedData
 * (CurrentUser scope). Secrets are encrypted per Windows user account and never stored in plain JSON.
 */
export class DpapiSecretStore implements ISecretStore {
  private readonly secretsDir: string;
  private readonly cache = new Map<SecretKeyName, string>();

  constructor(userDataDir: string) {
    this.secretsDir = path.join(userDataDir, 'vault');
    fs.mkdirSync(this.secretsDir, { recursive: true });
  }

  private filePathFor(key: SecretKeyName): string {
    return path.join(this.secretsDir, `${key}.dpapi`);
  }

  async getSecret(key: SecretKeyName): Promise<string | null> {
    if (this.cache.has(key)) {
      return this.cache.get(key) ?? null;
    }
    const target = this.filePathFor(key);
    if (!fs.existsSync(target)) {
      return null;
    }
    const cipherBase64 = fs.readFileSync(target, 'utf8').trim();
    if (!cipherBase64) return null;

    const plain = await this.dpapiUnprotect(cipherBase64);
    if (plain) {
      this.cache.set(key, plain);
    }
    return plain;
  }

  async setSecret(key: SecretKeyName, value: string): Promise<void> {
    const trimmed = value.trim();
    if (!trimmed) {
      await this.deleteSecret(key);
      return;
    }
    const cipherBase64 = await this.dpapiProtect(trimmed);
    fs.writeFileSync(this.filePathFor(key), cipherBase64, 'utf8');
    this.cache.set(key, trimmed);
  }

  async deleteSecret(key: SecretKeyName): Promise<void> {
    this.cache.delete(key);
    const target = this.filePathFor(key);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }

  async getAvailability(): Promise<SecretAvailability> {
    const availability = {} as SecretAvailability;
    for (const key of ALL_SECRET_KEYS) {
      const target = this.filePathFor(key);
      availability[key] = this.cache.has(key) || (fs.existsSync(target) && fs.statSync(target).size > 0);
    }
    return availability;
  }

  private async dpapiProtect(plainText: string): Promise<string> {
    const plainBase64 = Buffer.from(plainText, 'utf8').toString('base64');
    const script = [
      'Add-Type -AssemblyName System.Security',
      '$bytes = [Convert]::FromBase64String($env:CLICKY_DPAPI_IN)',
      '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[Convert]::ToBase64String($enc)',
    ].join('; ');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        env: { ...process.env, CLICKY_DPAPI_IN: plainBase64 },
        windowsHide: true,
        timeout: 10000,
      },
    );
    return stdout.trim();
  }

  private async dpapiUnprotect(cipherBase64: string): Promise<string | null> {
    const script = [
      'Add-Type -AssemblyName System.Security',
      '$bytes = [Convert]::FromBase64String($env:CLICKY_DPAPI_IN)',
      '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[Convert]::ToBase64String($dec)',
    ].join('; ');
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        {
          env: { ...process.env, CLICKY_DPAPI_IN: cipherBase64 },
          windowsHide: true,
          timeout: 10000,
        },
      );
      const outBase64 = stdout.trim();
      if (!outBase64) return null;
      return Buffer.from(outBase64, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }
}

export class InMemorySecretStore implements ISecretStore {
  private readonly store = new Map<SecretKeyName, string>();

  async getSecret(key: SecretKeyName): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async setSecret(key: SecretKeyName, value: string): Promise<void> {
    if (!value.trim()) {
      this.store.delete(key);
    } else {
      this.store.set(key, value.trim());
    }
  }

  async deleteSecret(key: SecretKeyName): Promise<void> {
    this.store.delete(key);
  }

  async getAvailability(): Promise<SecretAvailability> {
    const out = {} as SecretAvailability;
    for (const k of ALL_SECRET_KEYS) {
      out[k] = this.store.has(k);
    }
    return out;
  }
}
