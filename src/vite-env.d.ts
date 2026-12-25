import type { DoomBridgeApi } from '../electron/preload';

declare global {
  interface Window {
    doomApi?: DoomBridgeApi;
  }
}
