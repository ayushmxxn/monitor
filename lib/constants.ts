/** App-wide constants. Keep this the single source of truth for magic values. */

export const APP_NAME = 'Monitor';

/** Storage key prefixes, namespaced to avoid collisions as features grow. */
export const STORAGE_KEYS = {
  settings: 'local:settings',
} as const;

/** Timeout for a single background <-> UI message round trip. */
export const MESSAGE_TIMEOUT_MS = 5_000;

/** External feedback form, linked from Settings. */
export const FEEDBACK_URL = 'https://tally.so/r/0Qq7GN';

/** Creator social links, shown in the settings footer. */
export const CREATOR_TWITTER_URL = 'https://x.com/ayushmxxn';
/** Creator Discord server, linked from the settings footer social row. */
export const CREATOR_DISCORD_URL = 'https://discord.com/invite/kzk6uWey3g';

/** Chrome Web Store reviews page, linked from Settings for leaving a rating. */
export function getWebStoreUrl(): string {
  return 'https://chromewebstore.google.com/detail/monitor/jjdnkoklmjooifkkafkkpafkagamejjf/reviews';
}
