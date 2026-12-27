import { expect, test } from '@playwright/test';

const SHOP = '/shop/madina-tortlari';
const CONFIG_KEY = 'shop-config-madina-tortlari';

/** Uslub, shablon va bloklar "page_editor" bayrog'i ortida. */
const FEATURES = ['page_editor'];

test.beforeEach(async ({ page }) => {
  // Backend ishlamagan holat: konstruktor mahalliy saqlashga o'tadi
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.route('**/api/v1/features', (route) => route.fulfill({ json: FEATURES }));
});

test('Uslub tanlash, saqlash va avvalgi ko‘rinishga qaytish', async ({ page }) => {
  await page.goto('/constructor/madina-tortlari');
  const styles = page.getByRole('group', { name: 'Vitrina uslubi' });
  await expect(styles.getByRole('button', { name: /Klassik/ })).toHaveAttribute('aria-pressed', 'true');

  await styles.getByRole('button', { name: /Premium/ }).click();
  await expect(styles.getByRole('button', { name: /Premium/ })).toHaveAttribute('aria-pressed', 'true');

  await styles.getByRole('button', { name: "Avvalgi ko'rinishga qaytarish" }).click();
  await expect(styles.getByRole('button', { name: /Klassik/ })).toHaveAttribute('aria-pressed', 'true');

  await styles.getByRole('button', { name: /Shirin/ }).click();
  await page.getByRole('button', { name: /saqlash/i }).first().click();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}').theme_config?.theme?.style,
        CONFIG_KEY,
      ),
    )
    .toBe('sweet');

  await page.goto(SHOP);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Nunito/);
});

test('Yopiq do‘konda "Buyurtmalar ochiq" ko‘rinmaydi va FAQ yo‘qolmaydi', async ({ page }) => {
  // Toshkentda 22:00
  await page.clock.setFixedTime(new Date('2026-12-26T17:00:00Z'));
  await page.goto(SHOP);
  await page.evaluate(async (key) => {
    const { demoShop } = await import('/src/data/mock.ts' as string);
    const shop = structuredClone(demoShop);
    shop.work_hours_json = { enabled: true, open: '09:00', close: '20:00', days: [1, 2, 3, 4, 5, 6, 7] };
    shop.theme_config.texts.faqs = [{ q: 'Mening savolim?', a: 'Mening javobim' }];
    localStorage.setItem(key, JSON.stringify(shop));
  }, CONFIG_KEY);
  await page.reload();
  await expect(page.getByText('Hozir yopiq').first()).toBeVisible();
  await expect(page.getByText('Buyurtmalar ochiq')).toHaveCount(0);
  await expect(page.getByText('Mening savolim?')).toBeVisible();
});
