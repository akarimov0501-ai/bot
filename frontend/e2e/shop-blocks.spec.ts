import { expect, test } from '@playwright/test';

const SHOP = '/shop/madina-tortlari';
const CONFIG_KEY = 'shop-config-madina-tortlari';

/** Uslub, shablon va bloklar "page_editor" bayrog'i ortida. */
const FEATURES = ['page_editor'];

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.route('**/api/v1/features', (route) => route.fulfill({ json: FEATURES }));
});

test('Blok qo‘shish, to‘ldirish, joyini o‘zgartirish, saqlash va o‘chirish', async ({ page }) => {
  await page.goto('/constructor/madina-tortlari');
  await page.getByRole('button', { name: 'Bloklar' }).click();

  // Tanlangan mahsulotlar: tanlanmaguncha ogohlantirish chiqadi
  await page.getByRole('button', { name: "Blok qo'shish" }).click();
  await page.getByRole('button', { name: /Tanlangan mahsulotlar/ }).click();
  await expect(page.getByText("Ko'rinmaydi: Mahsulot tanlang")).toBeVisible();
  await page.getByRole('checkbox', { name: /Medovik 1 kg/ }).click();
  await expect(page.getByText("Ko'rinmaydi:")).toHaveCount(0);

  // Taymer: sarlavhasi o'zgartiriladi va eng tepaga ko'tariladi
  await page.getByRole('button', { name: "Blok qo'shish" }).click();
  await page.getByRole('button', { name: /Aksiya taymeri/ }).click();
  await page.getByLabel('Sarlavha', { exact: true }).fill('Bayram aksiyasi');
  await page.getByLabel('Aksiya tugash vaqti').fill('2099-12-31T23:59');
  await page.getByRole('button', { name: 'Bayram aksiyasi: yuqoriga' }).click();

  // Keraksiz blok tasdiqlangach o'chadi
  await page.getByRole('button', { name: "Blok qo'shish" }).click();
  await page.getByRole('button', { name: /Galereya/ }).click();
  await page.getByRole('button', { name: "Blokni o'chirish" }).click();
  await page.getByRole('button', { name: "Ha, o'chirish" }).click();
  await expect(page.getByRole('button', { name: 'Galereya: tahrirlash' })).toHaveCount(0);

  await page.getByRole('button', { name: /saqlash/i }).first().click();
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem(key) ?? '{}').theme_config?.blocks?.map(
            (b: { type: string }) => b.type,
          ),
        CONFIG_KEY,
      ),
    )
    .toEqual(['featured', 'countdown']);

  await page.goto(SHOP);
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings.filter({ hasText: 'Xit mahsulotlar' })).toBeVisible();
  await expect(page.getByRole('timer')).toBeVisible();
  const titles = await headings.allTextContents();
  expect(titles.indexOf('Xit mahsulotlar')).toBeLessThan(titles.indexOf('Menyu'));
});

test('Vitrina: galereya ochiladi, tugma kategoriyaga olib boradi, bo‘sh va eski blok yashirin', async ({
  page,
}) => {
  await page.goto(SHOP);
  await page.evaluate(async (key) => {
    const { demoShop } = await import('/src/data/mock.ts' as string);
    const shop = structuredClone(demoShop);
    shop.theme_config.blocks = [
      { id: 'g', type: 'gallery', title: 'Ishlarimiz', images: ['/demo/bun.svg', '/demo/tea.svg'] },
      { id: 't', type: 'image_text', title: 'Biz haqimizda', button_label: 'Ichimliklar sari', link_category_id: 4 },
      { id: 'r', type: 'reviews', title: 'Fikrlar', reviews: [{ name: 'Test', text: 'Yaxshi', rating: 4 }] },
      { id: 'e', type: 'benefits', title: 'Bo‘sh blok', benefits: [] },
      { id: 'x', type: 'countdown', title: 'Eski aksiya', ends_at: '2020-01-01T00:00:00+05:00' },
    ];
    localStorage.setItem(key, JSON.stringify(shop));
  }, CONFIG_KEY);
  await page.reload();

  await expect(page.getByRole('img', { name: '5 dan 4 baho' })).toBeVisible();
  await expect(page.getByText('Bo‘sh blok')).toHaveCount(0);
  await expect(page.getByText('Eski aksiya')).toHaveCount(0);

  await page.getByRole('button', { name: '1-rasmni kattalashtirish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ishlarimiz' });
  await expect(dialog.getByText('1 / 2')).toBeVisible();
  const next = dialog.getByRole('button', { name: 'Keyingi rasm' });
  await next.click();
  await expect(dialog.getByText('2 / 2')).toBeVisible();
  await expect(next).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Ichimliklar sari' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /Ichimliklar/ })).toBeVisible();
});
