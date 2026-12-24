import { storage } from 'wxt/utils/storage';

/** Whether the extension shows anything on Wandering Inn pages. */
export const enabledSetting = storage.defineItem<boolean>('local:enabled', {
  fallback: true,
});
