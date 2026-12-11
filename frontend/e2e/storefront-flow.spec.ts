import { expect, test } from '@playwright/test';

test.describe('Asosiy xaridor va sotuvchi oqimi', () => {
  test('Katalog -> Vitrina -> Savat -> Checkout -> Orders', async ({ page }) => {
    // 1. Katalog sahifasi
    await page.goto('/catalog');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // 2. Demo vitrinaga o'tish
    await page.goto('/shop/madina-tortlari');
    await expect(page.getByText('Madina Tortlari')).toBeVisible();

    // 3. Mahsulotni savatga qo'shish
    const addButtons = page.getByRole('button', { name: /savatga|qo'shish|\+/i });
    await addButtons.first().click();

    // 4. Savat oynasini ochish va buyurtmani rasmiylashtirishga o'tish
    const cartBar = page.getByRole('button', { name: /savat/i }).last();
    await cartBar.click();
    await expect(page.getByRole('heading', { name: 'Savat' })).toBeVisible();

    await page.getByRole('button', { name: /buyurtma berish/i }).click();
    await expect(page.getByRole('heading', { name: /buyurtmani rasmiylashtirish/i })).toBeVisible();

    // 5. Checkout formasini to'ldirish va yuborish
    await page.getByLabel('Ismingiz').fill('E2E Test Mijoz');
    await page.getByLabel('Telefon raqamingiz').fill('+998 90 123 45 67');
    await page.getByRole('button', { name: /buyurtma berish/i }).last().click();

    // Tasdiqlash ekrani
    await expect(page.getByRole('heading', { name: /buyurtma qabul qilindi/i })).toBeVisible();

    // 6. Orders sahifasida buyurtmani ko'rish va Analitika tabiga o'tish
    await page.goto('/orders/madina-tortlari');
    await expect(page.getByRole('heading', { name: 'Buyurtmalar' })).toBeVisible();
    await expect(page.getByText('E2E Test Mijoz')).toBeVisible();

    await page.getByRole('button', { name: 'Analitika' }).click();
    await expect(page.getByRole('button', { name: '7 kun' })).toBeVisible();
  });
});
