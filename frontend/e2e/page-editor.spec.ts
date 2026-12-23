import { expect, test, type Page } from '@playwright/test';
import { EDITOR, blockTitles as titles, mockServer } from './editorServer';

async function addText(page: Page, title: string) {
  await page.getByRole('button', { name: 'Blok', exact: true }).click();
  await page.getByRole('button', { name: /^Matn/ }).click();
  const heading = page.locator('[data-section^="block:"] h2 .editable-text').last();
  await heading.fill(title);
  await heading.blur();
}

test('Matn yoziladi, nusxalanadi, o‘chiriladi va faqat "Chop etish"dan keyin do‘konga chiqadi', async ({
  page,
}) => {
  const server = await mockServer(page);
  await page.goto(EDITOR);
  await addText(page, 'Bizning hikoya');
  await expect.poll(() => titles(server.draft?.config)).toEqual(['Bizning hikoya']);
  expect(titles(server.live)).toEqual([]);

  await page.getByRole('button', { name: 'Nusxa' }).click();
  await expect(page.locator('main h2', { hasText: 'Bizning hikoya' })).toHaveCount(2);
  await page.getByRole('button', { name: "O'chirish" }).click();
  await expect(page.locator('main h2', { hasText: 'Bizning hikoya' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Qaytarish', exact: true }).click();
  await expect(page.locator('main h2', { hasText: 'Bizning hikoya' })).toHaveCount(2);

  await page.getByRole('button', { name: 'Chop etish' }).click();
  await expect(page.getByText('Chop etildi')).toBeVisible();
  expect(titles(server.live)).toEqual(['Bizning hikoya', 'Bizning hikoya']);
  expect(server.draft).toBeNull();
  await page.waitForTimeout(1500);
  expect(server.draft).toBeNull();
});

test('Qoralama sahifa yangilangach ham turadi, "Orqaga" va "Oldinga" ishlaydi', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(EDITOR);
  await addText(page, 'Birinchi');
  await expect.poll(() => titles(server.draft?.config)).toEqual(['Birinchi']);
  await page.reload();
  await expect(page.locator('main h2', { hasText: 'Birinchi' })).toBeVisible();

  await addText(page, 'Ikkinchi');
  await page.getByRole('button', { name: 'Orqaga qaytarish' }).click();
  await expect(page.locator('main h2', { hasText: 'Ikkinchi' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Oldinga qaytarish' }).click();
  await expect(page.locator('main h2', { hasText: 'Ikkinchi' })).toBeVisible();
});

for (const [choice, expected] of [
  ['Mening qoralamam', ['Meniki']],
  ["Do'kondagi yangi dizayn", []],
] as const) {
  test(`Dizayn boshqa joyda o‘zgarsa so‘raladi: ${choice}`, async ({ page }) => {
    const server = await mockServer(page);
    await page.goto(EDITOR);
    await expect(page.getByRole('button', { name: 'Blok', exact: true })).toBeVisible();
    server.rev = 5;
    await addText(page, 'Meniki');
    await page.getByRole('button', { name: choice }).click();
    await expect(page.getByRole('button', { name: choice })).toHaveCount(0);
    await expect(page.locator('main h2', { hasText: 'Meniki' })).toHaveCount(expected.length);
    if (expected.length) {
      await expect.poll(() => titles(server.draft?.config)).toEqual([...expected]);
      expect(server.draft?.base_rev).toBe(5);
    } else {
      expect(server.draft).toBeNull();
    }
  });
}

test('Bo‘lim barmoq bilan suriladi va klaviatura bilan ham joyi o‘zgaradi', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(EDITOR);
  await page.getByRole('button', { name: 'Tartib' }).click();
  const order = () => server.draft?.config.sections_order as string[] | undefined;
  const initial = server.live.sections_order as string[];

  const handle = page.getByRole('button', { name: /joyini/ }).nth(1);
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }],
    });
  await touch('touchStart');
  for (const dy of [10, 30, 50, 60]) await touch('touchMove', dy);
  await touch('touchEnd');
  await expect.poll(() => order()?.indexOf(initial[1])).toBe(2);

  await page.getByRole('button', { name: /joyini/ }).nth(2).press('ArrowUp');
  await expect.poll(() => server.draft).toBeNull();
});

test('Saqlanmasa ogohlantiradi va qayta urinsa bo‘ladi', async ({ page }) => {
  const server = await mockServer(page);
  let offline = true;
  await page.route('**/editor/draft', (route) => (offline ? route.abort() : route.fallback()));
  await page.goto(EDITOR);
  await addText(page, 'Aloqasiz');
  await expect(page.getByRole('alert')).toContainText('saqlanmadi');
  offline = false;
  await page.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect.poll(() => titles(server.draft?.config)).toEqual(['Aloqasiz']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Bayroq o‘chiq bo‘lsa, Konstruktorda yangi imkoniyatlar ko‘rinmaydi', async ({ page }) => {
  await mockServer(page, []);
  await page.goto('/constructor/madina-tortlari');
  await page.getByRole('button', { name: 'Bloklar' }).click();
  await expect(page.getByRole('link', { name: /Tahrirxona/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: "Blok qo'shish" })).toHaveCount(0);
  await expect(page.getByText('Vitrina uslubi')).toHaveCount(0);
});
