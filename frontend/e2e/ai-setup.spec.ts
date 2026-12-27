import { expect, test, type Page } from '@playwright/test';

const SLUG = 'sinov';
const JSON_BOX = /"shop"/;

interface Options {
  owner?: boolean;
  plan?: string;
  /** Shuncha mahsulotdan keyin server tarif limitini qaytaradi. */
  limit?: number;
  /** Shu nomli mahsulotni server rad etadi. */
  reject?: string;
}

/** Backend o'rnida: bo'sh do'kon, mahsulot va kategoriyalarni eslab qoladi. */
async function openShop(page: Page, { owner = true, plan = 'trial', limit = 99, reject }: Options = {}) {
  const db = {
    products: [] as Record<string, unknown>[],
    categories: [] as Record<string, unknown>[],
    shop: {
      id: 7, owner_id: 1, slug: SLUG, name: 'Sinov', is_public: true, region: 'Toshkent shahri',
      district: 'Chilonzor tumani', category_type: 'Tortxona', payment_cash_enabled: true,
      payment_card_enabled: false, delivery_fee: '9000.00', free_delivery_threshold: null,
      work_hours_json: null, theme_config: { texts: { hero_title: 'Eski' } },
    } as Record<string, unknown>,
  };
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 404, json: { detail: 'yo‘q' } }));
  await page.route('**/api/v1/features', (route) => route.fulfill({ json: ['page_editor'] }));
  await page.route('**/api/v1/my-shops', (route) => route.fulfill({ json: owner ? [db.shop] : [] }));
  await page.route(`**/api/v1/shops/${SLUG}`, (route) => {
    if (route.request().method() === 'PATCH') {
      Object.assign(db.shop, route.request().postDataJSON());
      return route.fulfill({ json: db.shop });
    }
    return route.fulfill({
      json: { shop: db.shop, categories: db.categories, products: db.products, effective_plan: plan },
    });
  });
  await page.route(`**/api/v1/shops/${SLUG}/theme`, (route) => {
    db.shop.theme_config = route.request().postDataJSON().theme_config;
    return route.fulfill({ json: db.shop });
  });
  await page.route(`**/api/v1/shops/${SLUG}/categories`, (route) => {
    const row = { id: 100 + db.categories.length, shop_id: 7, ...route.request().postDataJSON() };
    db.categories.push(row);
    return route.fulfill({ status: 201, json: row });
  });
  await page.route(`**/api/v1/shops/${SLUG}/products`, (route) => {
    const body = route.request().postDataJSON();
    if (body.name === reject) return route.fulfill({ status: 422, json: { detail: [] } });
    if (db.products.length >= limit) {
      return route.fulfill({ status: 402, json: { detail: 'Bepul tarifda limit tugadi' } });
    }
    const row = { id: 200 + db.products.length, shop_id: 7, ...body, price: `${body.price}.00` };
    db.products.push(row);
    return route.fulfill({ status: 201, json: row });
  });
  await page.goto(`/constructor/${SLUG}`);
  await expect(page.getByText('Sinov').first()).toBeVisible();
  return db;
}

const dialog = (page: Page) => page.getByRole('dialog');

async function applyAi(page: Page, answer: unknown) {
  if (!(await dialog(page).count())) await page.getByTitle(/AI orqali/).click();
  await page
    .getByPlaceholder(JSON_BOX)
    .fill(typeof answer === 'string' ? answer : '```json\n' + JSON.stringify(answer) + '\n```');
  await page.getByRole('button', { name: /avtomatik yig'ish/ }).click();
}

async function save(page: Page) {
  await dialog(page).getByRole('button', { name: 'Yopish' }).click();
  await page.getByRole('button', { name: /saqlash/i }).first().click();
  await expect(page.getByRole('button', { name: /saqlandi/i }).first()).toBeVisible();
}

const names = (rows: Record<string, unknown>[]) => rows.map((r) => r.name);
const texts = (db: { shop: Record<string, unknown> }) =>
  (db.shop.theme_config as { texts: Record<string, unknown> }).texts;

test('Turi noto‘g‘ri qiymatlar konstruktorni qulatmaydi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const db = await openShop(page);
  await applyAi(page, {
    shop: { name: 777, phone: { a: 1 }, work_hours: 'har kuni' },
    theme: { primary_color: 5, layout: null },
    texts: { hero_title: { uz: 'Salom' }, hero_subtitle: 24, announcement: null, faqs: [null, 'x', { q: 1 }] },
    products: [null, { name: 'Tort', price: 1000, category: 5, unit: 1 }],
    blocks: [null, 'buzuq', { type: 'featured', title: 1, products: [null, 'tort'] }],
  });
  await expect(dialog(page).getByText(/yangilandi!/)).toBeVisible();
  await save(page);
  expect(errors).toEqual([]);
  expect(db.shop.name).toBe('777');
  expect(texts(db)).toMatchObject({ hero_title: 'Eski', hero_subtitle: '24' });
  expect(db.products).toMatchObject([{ name: 'Tort', unit: '1' }]);
});

test('Manzil vitrinaga AI bergan manzil bo‘lib tushadi, eslatma emas', async ({ page }) => {
  const db = await openShop(page);
  await applyAi(page, { shop: { address: 'Chilonzor 5' }, texts: { footer_note: 'Rahmat' } });
  await expect(dialog(page).getByText(/yangilandi!/)).toBeVisible();
  await save(page);
  expect(texts(db).footer_note).toBe('Chilonzor 5');

  const prompt = await page.evaluate(async () => {
    const { buildSetupPrompt } = await import('/src/components/constructor/AiSetupModal.tsx' as string);
    return [true, false].map(buildSetupPrompt);
  });
  for (const p of prompt) {
    expect(p).not.toContain('footer_note');
    expect(() => JSON.parse(p.match(/```json\n([\s\S]*?)```/)[1])).not.toThrow();
  }
});

test('Qayta qo‘llash mahsulotlarni ikkilantirmaydi', async ({ page }) => {
  const db = await openShop(page);
  const answer = {
    products: [
      { name: 'Napoleon', price: 90000, unit: '1 kg', category: 'Tortlar' },
      { name: 'Napoleon', price: 170000, unit: '2 kg', category: 'tortlar' },
      { name: 'Medovik', price: 80000 },
    ],
  };
  await applyAi(page, answer);
  await expect(dialog(page).getByText(/3 ta mahsulot qo'shildi/)).toBeVisible();
  // Saqlamasdan chiqib, qaytadan urinish
  await page.reload();
  await applyAi(page, { products: [...answer.products, { name: 'Ekler', price: 9000 }] });
  await expect(dialog(page).getByText(/1 ta mahsulot qo'shildi/)).toBeVisible();
  await expect(dialog(page).getByText(/3 ta mahsulot do'konda bor/)).toBeVisible();
  expect(db.products).toHaveLength(4);
  expect(names(db.categories)).toEqual(['Tortlar']);
});

test('Matnli narxlar o‘qiladi, bitta xato mahsulot qolganini to‘xtatmaydi', async ({ page }) => {
  const db = await openShop(page, { reject: 'Rad' });
  await applyAi(page, {
    products: [
      { name: 'A', price: '50 000' },
      { name: 'Rad', price: 1000 },
      { name: 'B', price: "60 000 so'm", unit: 'u'.repeat(80) },
      { name: 'C', price: '45 ming' },
      { name: 'D', price: 'kelishiladi' },
    ],
  });
  await expect(dialog(page).getByText(/3 ta mahsulot qo'shildi/)).toBeVisible();
  await expect(dialog(page).getByText(/Narxi tushunarsiz, qo'shilmadi: D/)).toBeVisible();
  await expect(dialog(page).getByText(/Server qabul qilmadi: Rad/)).toBeVisible();
  expect(db.products.map((p) => p.price)).toEqual(['50000.00', '60000.00', '45000.00']);
});

test('Tarif limiti va 15 talik chegara sotuvchiga aytiladi', async ({ page }) => {
  const db = await openShop(page, { limit: 10 });
  await applyAi(page, {
    products: Array.from({ length: 17 }, (_, i) => ({ name: `M${i}`, price: 1000 })),
  });
  await expect(dialog(page).getByText(/10 ta mahsulot qo'shildi/)).toBeVisible();
  await expect(dialog(page).getByText(/5 ta mahsulot qo'shilmadi: Bepul tarifda limit tugadi/)).toBeVisible();
  await expect(dialog(page).getByText(/2 tasi qoldi/)).toBeVisible();
  expect(db.products).toHaveLength(10);
});

test('Foydasiz JSON va ruxsatsiz do‘konda muvaffaqiyat xabari chiqmaydi', async ({ page }) => {
  await openShop(page);
  for (const answer of ['{}', '{"salom": 1}', '{"texts": {}}', '{"shop": {"name": "To\'liq emas"']) {
    await applyAi(page, answer);
    await expect(dialog(page).getByText(/topilmadi|o'qib bo'lmadi/)).toBeVisible();
    await expect(dialog(page).getByText('✅')).toHaveCount(0);
  }
});

for (const [title, options, message] of [
  ['Birovning do‘koni', { owner: false }, /egasi emassiz/],
  ['Muddati tugagan do‘kon', { plan: 'unpaid' }, /sinov muddati tugagan/],
] as const) {
  test(`${title}: AI hech narsa yozmaydi`, async ({ page }) => {
    const db = await openShop(page, options);
    await applyAi(page, { products: [{ name: 'A', price: 1000 }] });
    await expect(dialog(page).getByText(message)).toBeVisible();
    await expect(dialog(page).getByText('✅')).toHaveCount(0);
    expect(db.products).toHaveLength(0);
  });
}

test('Nusxalash bloklansa prompt matni ko‘rsatiladi', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
  });
  await openShop(page);
  await page.getByTitle(/AI orqali/).click();
  await page.getByRole('button', { name: 'Promptni nusxalash' }).click();
  await expect(page.getByLabel('Prompt matni')).toHaveValue(/QOIDALAR/);
  await expect(page.getByText('Nusxalandi!')).toHaveCount(0);
});

test('Noto‘g‘ri ish vaqti va yetkazish narxi saqlanmaydi, tushunarlisi tuzatiladi', async ({ page }) => {
  const db = await openShop(page);
  await applyAi(page, {
    shop: {
      delivery_fee: 'arzon',
      free_delivery_threshold: '150 000',
      work_hours: { enabled: true, open: 'ertalab', close: 'kech' },
    },
  });
  await expect(dialog(page).getByText(/Ish vaqti tushunarsiz: «ertalab – kech»/)).toBeVisible();
  await expect(dialog(page).getByText(/Yetkazish narxi tushunarsiz: «arzon»/)).toBeVisible();
  await save(page);
  expect(db.shop).toMatchObject({ delivery_fee: 9000, free_delivery_threshold: 150000, work_hours_json: null });

  await applyAi(page, { shop: { delivery_fee: '15 000', work_hours: { open: '9:00', close: '24:00' } } });
  await expect(dialog(page).getByText(/yangilandi!/)).toBeVisible();
  await save(page);
  expect(db.shop).toMatchObject({
    delivery_fee: 15000,
    work_hours_json: { enabled: true, open: '09:00', close: '23:59' },
  });
});

test('Aytilmagan ish vaqti yoqilib qolmaydi, ko‘rinmas belgi tozalanadi', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { readAiSetup } = await import('/src/data/aiSetup.ts' as string);
    const read = (work_hours: unknown) => {
      const { payload, warnings } = readAiSetup(JSON.stringify({ shop: { name: 'Do\0kon', work_hours } }));
      return [payload.shop.name, payload.shop.work_hours?.enabled ?? null, warnings.length];
    };
    return {
      empty: read({}),
      nulls: read({ enabled: true, open: null, close: null }),
      half: read({ enabled: true, open: '09:00' }),
      off: read({ enabled: false }),
      full: read({ open: '09:00', close: '18:00' }),
    };
  });
  expect(result).toEqual({
    empty: ['Dokon', null, 0],
    nulls: ['Dokon', null, 0],
    half: ['Dokon', null, 1],
    off: ['Dokon', false, 0],
    full: ['Dokon', true, 0],
  });
});

test('AI javobining turli ko‘rinishlari o‘qiladi', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { readAiSetup, readAiFaqs, toAmount } = await import('/src/data/aiSetup.ts' as string);
    const hero = (raw: string) => readAiSetup(raw).payload.texts.hero_title;
    return {
      trailing: hero('```json\n{"texts": {"hero_title": "Olma, ]",},}\n```'),
      smart: hero('{“texts”: {“hero_title”: “T”}}'),
      innerQuotes: hero('{"texts": {"hero_title": "“Eng” zo‘r {tort}",}}'),
      last: hero('```json\n{"texts":{"hero_title":"Namuna"}}\n```\nYakuniy:\n{"texts":{"hero_title":"Yakuniy"}}\nOmad [1]!'),
      wrapped: hero('[{"texts":{"hero_title":"T"}}]'),
      faqs: [
        readAiFaqs('[{"q":"S?","a":"J"},]'),
        readAiFaqs('{"texts":{"faqs":[{"savol":"S?","javob":"J"}]}}'),
      ],
      amounts: ['50.000', '50,000', '1,5 mln', '50 ming so‘m', '10-20 ming', '5$', '', -5, null].map(toAmount),
    };
  });
  expect(result).toEqual({
    trailing: 'Olma, ]',
    smart: 'T',
    innerQuotes: '“Eng” zo‘r {tort}',
    last: 'Yakuniy',
    wrapped: 'T',
    faqs: [[{ q: 'S?', a: 'J' }], [{ q: 'S?', a: 'J' }]],
    amounts: [50000, 50000, 1500000, 50000, undefined, undefined, undefined, undefined, undefined],
  });
});
