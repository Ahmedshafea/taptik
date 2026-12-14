import type { APIRequestContext, Locator, Page } from '@playwright/test';

/**
 * Signs in through the real form; returns the page on wherever sign-in landed.
 * A platform admin is turned away from the shops' page and signs in on the console's own page.
 */
export async function signIn(page: Page, email: string, password: string) {
  for (const path of ['/login', '/admin-console/login']) {
    await page.goto(path);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', password);
    await Promise.all([
      page.waitForURL((url) => !url.pathname.endsWith('/login') || url.search.includes('use_console'), { timeout: 30_000 }),
      page.click('form[action="/api/login"] button[type=submit]'),
    ]);
    if (!page.url().includes('use_console')) return page;
  }
  return page;
}

/** Fills the add-ons group editor: its name and its choices, one table row each. */
export async function fillGroup(editor: Locator, name: string, options: [string, string?][]) {
  await editor.locator('input[name=name]').fill(name);
  for (const [index, [option, price]] of options.entries()) {
    if ((await editor.getByTestId('editor-row').count()) <= index) await editor.getByTestId('editor-add-row').click();
    const row = editor.getByTestId('editor-row').nth(index);
    await row.locator('input[name=opt_name]').fill(option);
    if (price) await row.locator('input[name=opt_price]').fill(price);
  }
}

export async function status(request: APIRequestContext, path: string) {
  return (await request.get(path, { maxRedirects: 0 })).status();
}
