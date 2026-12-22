import { expect, test, type Page } from '@playwright/test';

const DEMO_LEAKS = ["Al-Farg'oniy", '31-dekabr', 'halol pishiriqlar', 'demo/'];

type Overrides = {
  theme?: Record<string, unknown>;
  texts?: Record<string, unknown>;
  shop?: Record<string, unknown>;
};

/** Backend `default_theme_config()` qaytaradigan ko'rinishdagi haqiqiy (demo bo'lmagan) do'kon. */
function makeShop({ theme = {}, texts = {}, shop = {} }: Overrides = {}) {
  return {
    id: 77,
    slug: 'gul',
    name: 'Gulnora Gullari',
    is_public: true,
    region: 'Samarqand viloyati',
    district: 'Samarqand shahri',
    category_type: "Gullar va sovg'alar",
    payment_cash_enabled: true,
    payment_card_enabled: false,
    min_prep_hours: 0,
    access_role: 'owner',
    theme_config: {
      theme: {
        mode: 'light',
        primary_color: '#1A6B72',
        background_color: '#EEF2F5',
        card_color: '#FFFFFF',
        text_color: '#102542',
        border_radius: 'md',
        layout: 'grid_2',
        ...theme,
      },
      branding: { logo_url: null, hero_banner_url: null, promo_banners: [] },
      texts: {
        hero_title: 'Gulnora Gullari',
        hero_subtitle: null,
        announcement: null,
        add_to_cart_label: 'Savatga',
        checkout_label: 'Buyurtma berish',
        footer_note: null,
        about_text: null,
        faqs: [],
        ...texts,
      },
      sections_order: ['hero', 'announcement', 'promos', 'categories', 'products', 'info', 'footer'],
      sections_hidden: [],
    },
    ...shop,
  };
}

/** API ni soxtalashtiradi; Constructor yuborgan theme_config larni qaytaradi. */
async function mockApi(page: Page, shop: ReturnType<typeof makeShop>) {
  const savedThemes: ReturnType<typeof makeShop>['theme_config'][] = [];
  let current = shop;
  await page.route(/telegram\.org|fonts\.googleapis/, (r) => r.abort());
  await page.route(
    (url) => url.pathname.startsWith('/api/v1/'),
    async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace('/api/v1', '');
      if (path === '/shops/gul/theme' && req.method() === 'PUT') {
        const { theme_config } = req.postDataJSON();
        savedThemes.push(theme_config);
        current = { ...current, theme_config };
        return route.fulfill({ json: current });
      }
      if (path === '/shops/gul' && req.method() !== 'GET') return route.fulfill({ json: current });
      if (path === '/shops/gul') {
        return route.fulfill({
          json: {
            shop: current,
            effective_plan: 'free',
            categories: [{ id: 1, shop_id: 77, name: 'Gullar', emoji: '🌷', sort_order: 1 }],
            products: [
              { id: 1, shop_id: 77, category_id: 1, name: 'Atirgul', price: 90000, unit: 'dona', is_available: true },
            ],
          },
        });
      }
      if (path === '/my-shops') return route.fulfill({ json: [current] });
      return route.fulfill({ status: 404, json: { detail: 'mock' } });
    },
  );
  return savedThemes;
}

async function setTashkentTime(page: Page, hhmm: string) {
  // 2026-06-10 — chorshanba
  await page.clock.setFixedTime(new Date(`2026-06-10T${hhmm}:00+05:00`));
}

const WORK_HOURS = { enabled: true, open: '09:00', close: '18:00', days: [1, 2, 3, 4, 5, 6] };

test.describe("Haqiqiy do'kon vitrinasi", () => {
  test("bo'sh matnlar o'rniga demo do'kon ma'lumoti chiqmaydi", async ({ page }) => {
    await mockApi(page, makeShop());
    await page.goto('/shop/gul?role=buyer');
    await expect(page.getByText('Atirgul').first()).toBeVisible();

    const html = await page.locator('#root').innerHTML();
    for (const leak of DEMO_LEAKS) expect(html).not.toContain(leak);
  });

  test("sotuvchi yozgan savol-javoblar ko'rinadi", async ({ page }) => {
    await mockApi(page, makeShop({ texts: { faqs: [{ q: 'Gul necha kun turadi?', a: 'Bir hafta.' }] } }));
    await page.goto('/shop/gul?role=buyer');
    await expect(page.getByRole('button', { name: 'Gul necha kun turadi?' })).toBeVisible();
    await expect(page.getByText('Bir hafta.')).toBeVisible();
    await expect(page.getByText('Buyurtmani qanday rasmiylashtiraman?')).toHaveCount(0);
  });

  test("Constructor saqlaganda FAQ o'chmaydi va demo matn yozilmaydi", async ({ page }) => {
    const faqs = [{ q: 'Gul necha kun turadi?', a: 'Bir hafta.' }];
    const saved = await mockApi(page, makeShop({ texts: { faqs } }));
    await page.goto('/constructor/gul?role=seller');
    await page.getByRole('button', { name: /^matn/i }).first().click();
    await page.getByLabel('Hero sarlavha').fill('Yangi nom');
    await page.getByRole('button', { name: /saqlash/i }).first().click();

    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0].texts.hero_title).toBe('Yangi nom');
    expect(saved[0].texts.faqs).toEqual(faqs);
    for (const leak of DEMO_LEAKS) expect(JSON.stringify(saved[0])).not.toContain(leak);
  });
});

test.describe('Ish vaqti holati', () => {
  test("yopiq do'kon hero, savat va checkoutda yopiq deb ko'rsatiladi", async ({ page }) => {
    await setTashkentTime(page, '22:30');
    await mockApi(page, makeShop({ shop: { work_hours_json: WORK_HOURS } }));
    await page.goto('/shop/gul?role=buyer');

    await expect(page.getByText('Hozir yopiq')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Buyurtmalar ochiq')).toHaveCount(0);

    await page.getByRole('button', { name: /Atirgul — Savatga/ }).click();
    await page.getByRole('button', { name: /savatni ko'rish/i }).click();
    await expect(page.getByText(/Do'kon hozir yopiq/)).toBeVisible();
    await page.getByRole('button', { name: 'Buyurtma berish' }).click();
    await expect(page.getByRole('heading', { name: /rasmiylashtirish/i })).toBeVisible();
    await expect(page.getByText(/Do'kon hozir yopiq/)).toBeVisible();
  });

  test("ochiq do'kon ochiq deb ko'rsatiladi", async ({ page }) => {
    await setTashkentTime(page, '12:00');
    await mockApi(page, makeShop({ shop: { work_hours_json: WORK_HOURS } }));
    await page.goto('/shop/gul?role=buyer');
    await expect(page.getByText('Ochiq', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Hozir yopiq')).toHaveCount(0);
  });

  test('tungi smena yarim tundan keyin kechagi ish kuniga tegishli', async ({ page }) => {
    // Faqat seshanba (2) 22:00–04:00; chorshanba 02:00 da hali ochiq.
    await setTashkentTime(page, '02:00');
    await mockApi(
      page,
      makeShop({ shop: { work_hours_json: { enabled: true, open: '22:00', close: '04:00', days: [2] } } }),
    );
    await page.goto('/shop/gul?role=buyer');
    await expect(page.getByText('22:00–04:00').first()).toBeVisible();
    await expect(page.getByText('Hozir yopiq')).toHaveCount(0);
  });
});

test.describe('Narx kontrasti (WCAG AA 4.5:1)', () => {
  const palettes: [string, Record<string, unknown>][] = [
    ['sariq', { primary_color: '#FACC15' }],
    ["standart, qorong'i", { mode: 'dark' }],
    ['Rose', { mode: 'dark', primary_color: '#E11D48', background_color: '#0B0F17', card_color: '#151B28', text_color: '#F8FAFC' }],
    ['Xurmo', { primary_color: '#228B3B', background_color: '#F7FAF5', text_color: '#112217' }],
    ['Ocean', { primary_color: '#0284C7', background_color: '#F1F5F9', text_color: '#0F172A' }],
    ['Mint', { primary_color: '#059669', background_color: '#ECFDF5', text_color: '#064E3B' }],
    ['Violet', { mode: 'dark', primary_color: '#8B5CF6', background_color: '#131129', card_color: '#1E1B42', text_color: '#EDE9FE' }],
  ];

  for (const [name, theme] of palettes) {
    test(name, async ({ page }) => {
      await mockApi(page, makeShop({ theme }));
      await page.goto('/shop/gul?role=buyer');
      const price = page.getByText("90 000 so'm", { exact: true });
      await expect(price).toBeVisible();

      const ratio = await price.evaluate((el) => {
        const lum = (css: string) => {
          const [r, g, b] = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
            const s = Number(v) / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const card = el.closest('article') as HTMLElement;
        const a = lum(getComputedStyle(el).color);
        const b = lum(getComputedStyle(card).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });
  }
});
