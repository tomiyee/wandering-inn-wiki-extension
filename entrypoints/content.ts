import { enabledSetting } from '@/utils/settings';

const BADGE_ID = 'wandering-inn-wiki-badge';

export default defineContentScript({
  matches: ['*://wanderinginn.com/*', '*://*.wanderinginn.com/*'],
  async main(ctx) {
    const unwatch = enabledSetting.watch(renderBadge);
    ctx.onInvalidated(() => {
      unwatch();
      renderBadge(false);
    });
    renderBadge(await enabledSetting.getValue());
  },
});

/** Placeholder UI that proves the extension is running on the page. */
function renderBadge(enabled: boolean) {
  document.getElementById(BADGE_ID)?.remove();
  if (!enabled) return;

  const badge = document.createElement('button');
  badge.id = BADGE_ID;
  badge.type = 'button';
  badge.textContent = 'Wiki extension active';
  badge.title = 'Dismiss';
  badge.style.cssText = `
    all: initial;
    position: fixed;
    right: 12px;
    bottom: calc(12px + env(safe-area-inset-bottom));
    z-index: 2147483647;
    padding: 12px 16px;
    border-radius: 999px;
    background: #1f4d3a;
    color: #fff;
    font: 600 14px system-ui, sans-serif;
    cursor: pointer;
  `;
  badge.addEventListener('click', () => badge.remove());
  document.body.append(badge);
}
