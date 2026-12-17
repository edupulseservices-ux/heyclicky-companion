import type { ClickyBridgeApi } from '../electron/preload';

declare global {
  interface Window {
    clickyApi?: ClickyBridgeApi;
  }
}
