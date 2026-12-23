import { expect, test } from '@playwright/test';

const CONSTRUCTOR = '/constructor/madina-tortlari';
const CONFIG_KEY = 'shop-config-madina-tortlari';

/** Uslub, shablon va bloklar "page_editor" bayrog'i ortida. */
const FEATURES = ['page_editor'];

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.route('**/api/v1/features', (route) => route.fulfill({ json: FEATURES }));
});

test('Shablon qo‘yish, boshqasiga almashtirish va bekor qilish', async ({ page }) => {
  await page.goto(CONSTRUCTOR);
  const templates = page.getByRole('region', { name: 'Soha shabloni' });
  const pressedStyle = page
    .getByRole('group', { name: 'Vitrina uslubi' })
    .locator('[aria-pressed="true"]');

  await expect(templates.getByText('"Tortxona" shabloni')).toBeVisible();
  await templates.getByRole('button', { name: "Shablonni qo'yish" }).click();
  await expect(pressedStyle).toContainText('Shirin');

  // Boshqa shablon oldingisining bloklari ustiga qo'shilib ketmaydi
  await templates.getByRole('button', { name: 'Boshqa soha shablonlari' }).click();
  await templates.getByRole('button', { name: /Oziq-ovqat/ }).click();
  await expect(pressedStyle).toContainText('Bozor');
  await page.getByRole('button', { name: 'Bloklar' }).click();
  await expect(page.getByRole('button', { name: /: tahrirlash$/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'Mavzu' }).click();
  await templates.getByRole('button', { name: 'Shablonni bekor qilish' }).click();
  await expect(pressedStyle).toContainText('Klassik');
  await page.getByRole('button', { name: 'Bloklar' }).click();
  await expect(page.getByRole('button', { name: /: tahrirlash$/ })).toHaveCount(0);
});

test('Shablon sotuvchi matni va bloklarini saqlaydi, sohalar ro‘yxatiga mos', async ({ page }) => {
  await page.goto('/catalog');
  const result = await page.evaluate(async () => {
    const { applyTemplate, shopTemplates } = await import('/src/data/shopTemplates.ts' as string);
    const { SHOP_CATEGORY_TYPES } = await import('/src/data/constants.ts' as string);
    const { normalizeThemeConfig } = await import('/src/data/shopStore.ts' as string);
    const own = normalizeThemeConfig({
      texts: { hero_subtitle: 'Mening shiorim' },
      blocks: [{ id: 'mine', type: 'gallery', title: 'Mening rasmlarim', images: ['/a.webp'] }],
    });
    const applied = applyTemplate(own, shopTemplates[0], []);
    return {
      sameTypes:
        JSON.stringify(shopTemplates.map((t: { categoryType: string }) => t.categoryType)) ===
        JSON.stringify(SHOP_CATEGORY_TYPES),
      emptyTexts: normalizeThemeConfig({ texts: { announcement: null } as never }).texts,
      subtitle: applied.texts.hero_subtitle,
      galleries: applied.blocks.filter((b: { type: string }) => b.type === 'gallery'),
    };
  });
  expect(result.sameTypes).toBe(true);
  expect(result.subtitle).toBe('Mening shiorim');
  expect(result.galleries).toEqual([
    { id: 'mine', type: 'gallery', title: 'Mening rasmlarim', images: ['/a.webp'] },
  ]);
  // Bo'sh matn o'rniga demo do'kon matni chiqmasligi kerak
  for (const field of ['hero_title', 'hero_subtitle', 'announcement', 'footer_note']) {
    expect(result.emptyTexts[field]).toBeUndefined();
  }
});

test('AI: uslub va bloklar qo‘yiladi, soxta fikrlar rad etiladi, takrorlanmaydi', async ({ page }) => {
  await page.goto(CONSTRUCTOR);
  const payload = {
    theme: { style: 'premium', primary_color: '#C0A060' },
    blocks: [
      { type: 'featured', title: 'AI tanlovi', products: ['napoleon 1 kg', 'Yo‘q mahsulot'] },
      { type: 'benefits', title: 'Afzalligimiz', benefits: [{ icon: 'truck', title: 'Tez yetkazish' }] },
      { type: 'image_text', title: 'Tariximiz', text: 'Matn', button_label: 'Ko‘rish', category: 'ichimliklar' },
      { type: 'countdown', title: 'Noto‘g‘ri sana', ends_at: 'yakshanba' },
      { type: 'reviews', title: 'Soxta', reviews: [{ name: 'AI', text: 'Zo‘r', rating: 5 }] },
      'buzuq',
    ],
  };
  const apply = async () => {
    await page.getByTitle(/AI orqali/).click();
    await page.getByPlaceholder(/"shop"/).fill('```json\n' + JSON.stringify(payload) + '\n```');
    await page.getByRole('button', { name: /avtomatik yig'ish/ }).click();
    await expect(page.getByText(/yangilandi!/)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Yopish' }).click();
  };
  await apply();
  await apply();
  await page.getByRole('button', { name: /saqlash/i }).first().click();
  await expect
    .poll(() => page.evaluate((k) => Boolean(localStorage.getItem(k)), CONFIG_KEY))
    .toBe(true);
  const config = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? '{}').theme_config,
    CONFIG_KEY,
  );
  expect(config.theme).toMatchObject({
    style: 'premium',
    primary_color: '#C0A060',
    background_color: '#12100E',
  });
  const types = config.blocks.map((b: { type: string }) => b.type);
  expect(types).toEqual(['featured', 'benefits', 'image_text', 'countdown']);
  expect(config.blocks[0].product_ids).toHaveLength(1);
  expect(config.blocks[2].link_category_id).toBe(4);
  expect(config.blocks[3].ends_at).toBeUndefined();

  // Promptdagi namuna JSON yaroqli bo'lishi shart
  const example = await page.evaluate(async () => {
    const { buildSetupPrompt } = await import('/src/components/constructor/AiSetupModal.tsx' as string);
    return JSON.parse(buildSetupPrompt(true).match(/```json\n([\s\S]*?)```/)[1]);
  });
  expect(example.blocks).toHaveLength(4);
});
