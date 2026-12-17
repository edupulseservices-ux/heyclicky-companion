import fs from 'node:fs';
import path from 'node:path';
import { HistoryEntry } from '../../shared/types';

/**
 * Opt-in conversation summary history repository.
 * Never persists screenshots or raw audio; only stores short text summaries when user enables saveHistoryOptIn.
 */
export class SessionRepository {
  private readonly filePath: string;
  private entries: HistoryEntry[] = [];
  private readonly maxEntries = 50;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'history.json');
  }

  loadIfOptedIn(optIn: boolean): HistoryEntry[] {
    if (!optIn) {
      return [];
    }
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as HistoryEntry[];
      if (Array.isArray(parsed)) {
        this.entries = parsed.slice(-this.maxEntries);
      }
    } catch {
      this.entries = [];
    }
    return [...this.entries];
  }

  append(entry: HistoryEntry, optIn: boolean): HistoryEntry[] {
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    if (optIn) {
      fs.writeFileSync(this.filePath, JSON.stringify(this.entries, null, 2), 'utf8');
    }
    return [...this.entries];
  }

  getAll(): HistoryEntry[] {
    return [...this.entries];
  }

  clearAll(): void {
    this.entries = [];
    if (fs.existsSync(this.filePath)) {
      fs.unlinkSync(this.filePath);
    }
  }
}
