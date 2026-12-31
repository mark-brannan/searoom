// The Chromium the scripts drive: dark (the night theme is the app's identity),
// the first-run intro seen, the opening mesh pinned.
import { chromium } from 'playwright';

// swiftshader: headless CI has no GPU, and the 3D canvas must still draw.
export const launch = ({ gl = false } = {}) =>
  chromium.launch(gl ? { args: ['--use-gl=swiftshader'] } : {});

export async function newContext(browser, options = {}, { introSeen = true } = {}) {
  const context = await browser.newContext({ colorScheme: 'dark', ...options });
  await context.addInitScript((seen) => {
    // the first-run intro (#108) would cover the page
    if (seen) localStorage.setItem('searoom.introSeen', '1');
    // the opening mesh is random (searoom#174); pin it to the hull's first variant
    Math.random = () => 0;
  }, introSeen);
  return context;
}
