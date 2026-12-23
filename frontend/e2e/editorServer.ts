import type { Page } from '@playwright/test';

export const EDITOR = '/editor/madina-tortlari';

export interface Server {
  live: Record<string, unknown>;
  rev: number;
  draft: { config: Record<string, unknown>; base_rev: number } | null;
}

/** Backend o'rnida: do'kon dizayni, qoralama va versiya raqami bilan ishlaydi. */
export async function mockServer(page: Page, features: string[] = ['page_editor']): Promise<Server> {
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.route('**/api/v1/features', (route) => route.fulfill({ json: features }));
  await page.goto('/');
  const demo = await page.evaluate(async () => {
    const m = await import('/src/data/mock.ts' as string);
    return { shop: m.demoShop, categories: m.demoCategories, products: m.demoProducts };
  });
  const server: Server = { live: demo.shop.theme_config, rev: 0, draft: null };
  const state = () => ({ theme_config: server.live, theme_rev: server.rev, draft: server.draft });

  await page.route(/\/api\/v1\/shops\/[^/]+$/, (route) =>
    route.fulfill({ json: { ...demo, shop: { ...demo.shop, theme_config: server.live } } }),
  );
  await page.route('**/api/v1/shops/*/editor', (route) => route.fulfill({ json: state() }));
  await page.route(/\/editor\/(draft|publish)$/, (route) => {
    const request = route.request();
    if (request.method() === 'DELETE') {
      server.draft = null;
      return route.fulfill({ status: 204 });
    }
    const body = request.postDataJSON();
    if (body.base_rev !== server.rev) {
      return route.fulfill({ status: 409, json: { detail: "Dizayn boshqa joyda o'zgargan" } });
    }
    if (request.url().endsWith('/publish')) {
      server.live = body.theme_config;
      server.rev += 1;
      server.draft = null;
    } else {
      server.draft = { config: body.theme_config, base_rev: body.base_rev };
    }
    return route.fulfill({ json: state() });
  });
  return server;
}

export const blockTitles = (config: Record<string, unknown> | undefined) =>
  ((config?.blocks ?? []) as { title?: string }[]).map((b) => b.title);
