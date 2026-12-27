import { expect, test, type Page } from '@playwright/test';

const SLUG = 'test-dokon';
const SHOP_URL = `/shop/${SLUG}`;

interface Setup {
  theme?: Record<string, unknown>;
  shop?: Record<string, unknown>;
  categories?: boolean;
  count?: number;
  price?: number;
}

/** Do'kon brauzer xotirasidan ochiladi: bu testlarga backend kerak emas. */
async function openShop(page: Page, setup: Setup = {}, url = SHOP_URL) {
  const { theme = {}, shop = {}, categories = true, count = 4, price = 90000 } = setup;
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.addInitScript(
    ([key, config, catalogKey, catalog]) => {
      localStorage.setItem(key, config);
      localStorage.setItem(catalogKey, catalog);
    },
    [
      `shop-config-${SLUG}`,
      JSON.stringify({
        id: 77,
        slug: SLUG,
        name: "Test do'kon",
        is_public: true,
        region: "Farg'ona viloyati",
        district: "Farg'ona shahri",
        category_type: 'Kiyim-kechak',
        payment_cash_enabled: true,
        payment_card_enabled: false,
        theme_config: { theme, branding: { promo_banners: [] }, texts: {} },
        ...shop,
      }),
      `shop-catalog-${SLUG}`,
      JSON.stringify({
        categories: categories
          ? [
              { id: 1, shop_id: 77, name: 'Kurtkalar', sort_order: 1 },
              { id: 2, shop_id: 77, name: 'Shimlar', sort_order: 2 },
            ]
          : [],
        products: Array.from({ length: count }, (_, i) => ({
          id: 100 + i,
          shop_id: 77,
          category_id: categories ? (i < count / 2 ? 1 : 2) : null,
          name: `Mahsulot ${i + 1}`,
          description: 'Issiq va yengil',
          price,
          compare_at_price: price * 1.2,
          unit: 'dona',
          is_available: true,
        })),
      }),
    ] as const,
  );
  await page.goto(url);
  await expect(page.locator('#products-section')).toBeVisible();
}

const cards = (page: Page) => page.locator('#products-section article');

for (const style of ['classic', 'minimal', 'sweet', 'premium', 'bazaar']) {
  for (const layout of ['grid_2', 'list_1', 'banner']) {
    test(`Katta narx tor kartaga sig‘adi: ${style}, ${layout}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await openShop(page, { theme: { style, layout }, price: 125_000_000, count: 2 });
      const problems = () =>
        cards(page).evaluateAll((articles) =>
          articles.flatMap((article) => {
            const bounds = article.getBoundingClientRect();
            const buttons = [...article.querySelectorAll('button')].map((b) =>
              b.getBoundingClientRect(),
            );
            return [...article.querySelectorAll('.tabular-nums')]
              .filter((el) => el.textContent?.includes('000'))
              .flatMap((el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const text = range.getBoundingClientRect();
                const clipped = text.right > bounds.right || text.left < bounds.left;
                const covered = buttons.some(
                  (b) =>
                    b.left < text.right - 1 &&
                    b.right > text.left + 1 &&
                    b.top < text.bottom - 1 &&
                    b.bottom > text.top + 1,
                );
                return clipped || covered ? [`${el.textContent}: ${clipped ? 'kesilgan' : 'tugma ostida'}`] : [];
              });
          }),
        );
      expect(await problems()).toEqual([]);
      await cards(page).first().getByRole('button').click();
      await expect(cards(page).first().getByRole('button', { name: "Ko'paytirish" })).toBeVisible();
      expect(await problems()).toEqual([]);
    });
  }
}

test('"Orqaga" ochiq oynani yopadi, do‘kondan chiqarmaydi', async ({ page }) => {
  await page.goto('/catalog');
  await openShop(page);
  const dialog = page.getByRole('dialog');

  await cards(page).first().click({ position: { x: 40, y: 40 } });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${SHOP_URL}$`));

  // Tugma bilan yopilgan oyna tarixda iz qoldirmaydi; savat o'rniga buyurtma oynasi ochiladi
  await cards(page).first().click({ position: { x: 40, y: 40 } });
  await dialog.getByRole('button', { name: 'Yopish' }).click();
  await expect(dialog).toHaveCount(0);
  await cards(page).first().getByRole('button').click();
  await page.getByRole('button', { name: /Savatni ko/ }).click();
  await dialog.getByRole('button', { name: 'Buyurtma berish' }).click();
  await expect(page.getByRole('heading', { name: 'Buyurtmani rasmiylashtirish' })).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${SHOP_URL}$`));

  await page.goBack();
  await expect(page).toHaveURL(/\/catalog$/);
});

test('Telegramning "orqaga" tugmasi oyna ochilganda chiqadi va uni yopadi', async ({ page }) => {
  await page.route('**/telegram-web-app.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: '' }),
  );
  await page.addInitScript(() => {
    const state = { visible: false, callbacks: new Set<() => void>() };
    Object.assign(window, {
      tgBack: state,
      Telegram: {
        WebApp: {
          initData: 'test',
          ready() {},
          expand() {},
          isVersionAtLeast: () => true,
          BackButton: {
            show: () => (state.visible = true),
            hide: () => (state.visible = false),
            onClick: (cb: () => void) => state.callbacks.add(cb),
            offClick: (cb: () => void) => state.callbacks.delete(cb),
          },
        },
      },
    });
  });
  type Win = Window & { tgBack: { visible: boolean; callbacks: Set<() => void> } };
  const visible = () => page.evaluate(() => (window as unknown as Win).tgBack.visible);

  await openShop(page);
  expect(await visible()).toBe(false);
  await cards(page).first().click({ position: { x: 40, y: 40 } });
  await expect.poll(visible).toBe(true);
  await page.evaluate(() => (window as unknown as Win).tgBack.callbacks.forEach((cb) => cb()));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(visible).toBe(false);
});

test('Yopiq do‘kon ogohlantiradi, lekin buyurtmani oladi', async ({ page }) => {
  // Toshkentda shanba, 22:00
  await page.clock.setFixedTime(new Date('2026-12-26T17:00:00Z'));
  await openShop(page, {
    shop: { work_hours_json: { enabled: true, open: '09:00', close: '20:00', days: [1, 2, 3, 4, 5, 6] } },
  });
  const dialog = page.getByRole('dialog');
  const notice = dialog.getByText(/hozir yopiq.*dushanba kuni soat 09:00 da/);
  await cards(page).first().getByRole('button').click();
  await page.getByRole('button', { name: /Savatni ko/ }).click();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: 'Buyurtma berish' }).click();
  await expect(notice).toBeVisible();
  await page.getByLabel('Telefon raqamingiz').fill('+998901234567');
  await dialog.getByRole('button', { name: 'Buyurtma berish' }).click();
  await expect(dialog.getByRole('heading', { name: 'Buyurtma qabul qilindi' })).toBeVisible();
  await expect(notice).toBeVisible();
});

test('Ish vaqti: ochiq, tungi smena, keyingi ochilish', async ({ page }) => {
  await page.goto('/catalog');
  const result = await page.evaluate(async () => {
    const { getShopOpenStatus } = await import('/src/utils/workHours.ts' as string);
    const at = (utc: string, open: string, close: string, days: number[]) => {
      const s = getShopOpenStatus({ enabled: true, open, close, days }, new Date(utc));
      return s.isOpen ? 'ochiq' : s.opensLabel;
    };
    return {
      // Toshkent = UTC+5; 2026-12-26 — shanba
      open: at('2026-12-26T07:00:00Z', '09:00', '20:00', [6]),
      beforeOpen: at('2026-12-26T02:00:00Z', '09:00', '20:00', [6]),
      tomorrow: at('2026-12-26T17:00:00Z', '09:00', '20:00', [6, 7]),
      nextWeek: at('2026-12-26T17:00:00Z', '09:00', '20:00', [6]),
      fridayNight: at('2026-12-25T20:00:00Z', '18:00', '02:00', [5]),
      afterNight: at('2026-12-25T22:00:00Z', '18:00', '02:00', [5, 6]),
      allDay: at('2026-12-26T17:00:00Z', '00:00', '00:00', []),
      allDaySaturday: at('2026-12-26T18:59:00Z', '00:00', '00:00', [6]),
      allDayEnded: at('2026-12-26T19:00:00Z', '00:00', '00:00', [6]),
      allDayLabel: getShopOpenStatus({ enabled: true, open: '00:00', close: '00:00', days: [] })
        .scheduleLabel,
      off: getShopOpenStatus({ enabled: false, open: '09:00', close: '20:00', days: [] }),
    };
  });
  expect(result).toEqual({
    open: 'ochiq',
    beforeOpen: 'bugun soat 09:00 da',
    tomorrow: 'ertaga soat 09:00 da',
    nextWeek: 'shanba kuni soat 09:00 da',
    fridayNight: 'ochiq',
    afterNight: 'bugun soat 18:00 da',
    allDay: 'ochiq',
    allDaySaturday: 'ochiq',
    allDayEnded: 'shanba kuni soat 00:00 da',
    allDayLabel: '24 soat',
    off: null,
  });
});

test('Kategoriya almashganda ro‘yxat boshidan ko‘rinadi', async ({ page }) => {
  await openShop(page, { count: 40 });
  await page.evaluate(() => window.scrollTo(0, 2500));
  await page.getByRole('button', { name: 'Shimlar' }).click();
  const heading = page.getByRole('heading', { name: 'Shimlar' });
  await expect(heading).toBeInViewport();
  const gap = () =>
    page.evaluate(() => {
      const filters = document.getElementById('shop-filters')!.getBoundingClientRect();
      const title = document.querySelector('#products-section h2')!.getBoundingClientRect();
      return title.top - filters.bottom;
    });
  await expect.poll(gap).toBeGreaterThanOrEqual(0);

  // Ro'yxat boshi ko'rinib turgan bo'lsa, sahifa sakramaydi
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Kurtkalar' }).click();
  await expect(page.getByRole('heading', { name: 'Kurtkalar' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('Kategoriyasiz do‘konda ham qidiruv ishlaydi', async ({ page }) => {
  await openShop(page, { categories: false, count: 12 });
  await page.getByLabel('Mahsulot qidirish').fill('Mahsulot 12');
  await expect(cards(page)).toHaveCount(1);
});

test('Juda kam mahsulotda ortiqcha qidiruv chiqmaydi', async ({ page }) => {
  await openShop(page, { categories: false, count: 3 });
  await expect(page.getByLabel('Mahsulot qidirish')).toHaveCount(0);
});

test('Asosiy rang och bo‘lsa ham narx o‘qiladi, tugma rangi o‘zgarmaydi', async ({ page }) => {
  await page.goto('/catalog');
  const result = await page.evaluate(async () => {
    const { buildCssVars, contrastRatio } = await import('/src/context/ThemeContext.tsx' as string);
    const { normalizeThemeConfig } = await import('/src/data/shopStore.ts' as string);
    const { shopStyles } = await import('/src/data/shopStyles.ts' as string);
    const failures: string[] = [];
    for (const style of shopStyles) {
      for (const primary of [style.theme.primary_color, '#FACC15', '#FFFFFF', '#000000', '#22C55E', '#1E3A8A']) {
        const vars = buildCssVars(
          normalizeThemeConfig({ theme: { ...style.theme, style: style.id, primary_color: primary } }),
          false,
        );
        const worst = Math.min(
          contrastRatio(vars['--shop-primary-text'], vars['--shop-card']),
          contrastRatio(vars['--shop-primary-text'], vars['--shop-bg']),
        );
        if (worst < 4.5 || vars['--shop-primary'] !== primary) {
          failures.push(`${style.id} ${primary}: ${worst.toFixed(2)}`);
        }
      }
    }
    return failures;
  });
  expect(result).toEqual([]);
});
