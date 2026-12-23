import { expect, test, type Page } from '@playwright/test';
import { EDITOR, mockServer, type Server } from './editorServer';

const SHOP = '/shop/madina-tortlari';

interface SavedPage {
  id: string;
  title: string;
  in_menu: boolean;
  sections_order: string[];
}

const pagesOf = (config: Record<string, unknown> | undefined) =>
  ((config?.pages ?? []) as SavedPage[]).map((p) => p.id);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.locator('main').getByRole('heading', { level: 1, name });

async function createPage(page: Page, preset: RegExp) {
  await button(page, 'Sahifalar').click();
  await page.getByLabel('Yangi sahifa').getByRole('button', { name: preset }).click();
}

/** Do'konga to'g'ridan-to'g'ri sahifali dizayn qo'yadi. */
function publishPages(server: Server) {
  server.live = {
    ...server.live,
    blocks: [
      { id: 'a1', type: 'text', title: 'Bizning tarix', text: '2015-yildan beri' },
      { id: 'a2', type: 'button', button_label: 'Tortlarni ko‘rish', link_category_id: 1 },
      { id: 'b1', type: 'text' },
      { id: 'c1', type: 'text', text: 'Maxfiy narxlar' },
      { id: 'h1', type: 'button', button_label: 'Biz haqimizda batafsil', link_page_id: 'biz' },
    ],
    pages: [
      { id: 'biz', title: 'Biz haqimizda', sections_order: ['block:a1', 'block:a2'] },
      { id: 'bosh', title: 'To‘ldirilmagan', sections_order: ['block:b1'] },
      { id: 'yopiq', title: 'Hamkorlarga', in_menu: false, sections_order: ['block:c1'] },
    ],
  };
}

test('Sahifa yaratiladi, to‘ldiriladi va chop etilgach xaridor menyusida chiqadi', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(EDITOR);
  await createPage(page, /^Biz haqimizda/);
  await expect(heading(page, 'Biz haqimizda')).toBeVisible();

  await page.locator('main').getByRole('textbox', { name: 'Matn yozing' }).first().fill('Salom');
  await heading(page, 'Biz haqimizda').getByRole('textbox').fill('Biz kimmiz');
  await expect
    .poll(() => (server.draft?.config.pages as SavedPage[] | undefined)?.[0])
    .toMatchObject({ id: 'biz-haqimizda', title: 'Biz kimmiz', in_menu: true });
  expect(pagesOf(server.live)).toEqual([]);

  await button(page, 'Chop etish').click();
  await page.getByRole('link', { name: "Do'konni ko'rish" }).click();
  await expect(page).toHaveURL(`${SHOP}/biz-haqimizda`);
  await expect(page.getByRole('heading', { level: 1, name: 'Biz kimmiz' })).toBeVisible();
  await expect(page.locator('[contenteditable]')).toHaveCount(0);

  await page.getByRole('navigation').getByRole('link', { name: 'Bosh sahifa' }).click();
  await expect(page).toHaveURL(SHOP);
  await expect(page.getByRole('heading', { name: 'Menyu' })).toBeVisible();
});

test('Sahifa nusxalanadi, o‘chiriladi va qaytariladi, bloklari aralashib ketmaydi', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(EDITOR);
  await createPage(page, /^Yetkazib berish/);
  await button(page, 'Sahifalar').click();
  await button(page, 'Nusxa olish').click();
  await expect(heading(page, 'Yetkazib berish nusxa')).toBeVisible();
  await expect
    .poll(() => pagesOf(server.draft?.config))
    .toEqual(['yetkazib-berish', 'yetkazib-berish-2']);
  const [first, second] = server.draft!.config.pages as SavedPage[];
  expect(second.sections_order).toHaveLength(3);
  expect(second.sections_order.some((s) => first.sections_order.includes(s))).toBe(false);

  await button(page, 'Sahifalar').click();
  await button(page, "Sahifani o'chirish").click();
  await expect(page.locator('main nav').getByRole('link')).toHaveCount(2);
  await expect.poll(() => pagesOf(server.draft?.config)).toEqual(['yetkazib-berish']);
  expect(server.draft!.config.blocks).toHaveLength(3);

  await button(page, 'Qaytarish').click();
  await expect(heading(page, 'Yetkazib berish nusxa')).toBeVisible();

  // Yaratishni bekor qilsa, yo'q sahifada qolib ketmaydi
  await button(page, 'Orqaga qaytarish').click();
  await expect(page.locator('main nav').getByRole('link')).toHaveCount(2);
  await expect(page.locator('main').getByRole('heading', { name: 'Menyu' })).toBeVisible();
});

test('Blok ochiq sahifaga qo‘shiladi, suriladi va sahifalar tartibi o‘zgaradi', async ({ page }) => {
  const server = await mockServer(page);
  publishPages(server);
  const home = server.live.sections_order;
  await page.goto(EDITOR);
  await page.locator('main nav').getByRole('link', { name: 'Biz haqimizda' }).click();
  await button(page, 'Blok').click();
  await page.getByRole('button', { name: /^Galereya/ }).click();
  await button(page, 'Panelni yopish').click();
  await button(page, 'Tepaga').click();

  const saved = () => server.draft?.config.pages as SavedPage[] | undefined;
  await expect.poll(() => saved()?.[0].sections_order.length).toBe(3);
  await expect.poll(() => saved()?.[0].sections_order.indexOf('block:a2')).toBe(2);
  const homeSections = server.draft!.config.sections_order as string[];
  expect(homeSections.filter((s) => s !== 'block:h1')).toEqual(home);

  await button(page, 'Tanlovni bekor qilish').click();
  await button(page, 'Sahifalar').click();
  await page.getByRole('button', { name: /^Hamkorlarga: joyini/ }).press('ArrowUp');
  await page.getByRole('button', { name: 'Hamkorlarga: menyuda ko‘rsatish' }).click();
  await expect.poll(() => saved()?.map((p) => p.id)).toEqual(['biz', 'yopiq', 'bosh']);
  await expect.poll(() => saved()?.[1].in_menu).toBe(true);
});

test('Xaridor: menyu, tugmalar va noto‘g‘ri manzil', async ({ page }) => {
  const server = await mockServer(page);
  publishPages(server);
  await page.goto(SHOP);
  const menu = page.getByRole('navigation', { name: "Do'kon sahifalari" });
  // To'ldirilmagan va menyudan olingan sahifalar chiqmaydi
  await expect(menu.getByRole('link')).toHaveText(['Bosh sahifa', 'Biz haqimizda']);

  await page.getByRole('link', { name: 'Biz haqimizda batafsil' }).click();
  await expect(page).toHaveURL(`${SHOP}/biz`);
  await expect(menu.getByRole('link', { name: 'Biz haqimizda' })).toHaveAttribute('aria-current', 'page');

  // Ichki sahifadagi tugma bosh sahifadagi kategoriyani ochadi
  await page.getByRole('button', { name: 'Tortlarni ko‘rish' }).click();
  await expect(page).toHaveURL(SHOP);
  await expect(page.locator('#products-section')).toBeInViewport();
  await expect(page.getByText('Kruassan (shokoladli)')).toHaveCount(0);

  await page.goto(`${SHOP}/yopiq`);
  await expect(page.getByText('Maxfiy narxlar')).toBeVisible();
  await page.goto(`${SHOP}/eski-sahifa`);
  await expect(page).toHaveURL(SHOP);
});
