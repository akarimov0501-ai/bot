import { getCurrentUser, getInitData } from '@/sdk/telegram';
import type { Category, DiscountReason, MarketProduct, Order, OrderStatus, Product, Shop, ThemeConfig } from '@/types';

const API_BASE = '/api/v1';

function buildAuthHeader(): string | null {
  const initData = getInitData();
  if (initData) {
    return `tma ${initData}`;
  }
  if (import.meta.env.PROD) {
    return null;
  }
  const u = getCurrentUser();
  const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Aziz Demo';
  return `tma dev:${u.id}:${fullName}`;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Authorization')) {
    const authHeader = buildAuthHeader();
    if (authHeader) {
      headers.set('Authorization', authHeader);
    }
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    cache: 'no-store',
    ...init,
    headers,
  });
  if (!res.ok) {
    let detail = `Xatolik (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/* ---------------- Storefront & Catalog ---------------- */

export interface StorefrontApiResponse {
  shop: Shop;
  categories: Category[];
  products: Product[];
  effective_plan: string;
  trial_ends_at?: string | null;
  joined_at?: string | null;
  pro_ends_at?: string | null;
}

export function fetchPublicCatalog(params?: {
  region?: string;
  district?: string;
  category_type?: string;
  q?: string;
}): Promise<Shop[]> {
  const sp = new URLSearchParams();
  if (params?.region) sp.set('region', params.region);
  if (params?.district) sp.set('district', params.district);
  if (params?.category_type) sp.set('category_type', params.category_type);
  if (params?.q) sp.set('q', params.q);
  const qs = sp.toString();
  return request<Shop[]>(`/catalog${qs ? `?${qs}` : ''}`);
}

export type MarketSort = 'new' | 'cheap' | 'expensive';

export async function fetchMarketApi(
  filters: Record<string, string>,
  offset: number,
): Promise<{ items: MarketProduct[]; has_more: boolean }> {
  const sp = new URLSearchParams(filters);
  sp.set('offset', String(offset));
  const page = await request<{ items: MarketProduct[]; has_more: boolean }>(`/market/products?${sp}`);
  return {
    has_more: page.has_more,
    items: page.items.map((p) => ({
      ...p,
      price: Number(p.price),
      compare_at_price: p.compare_at_price != null ? Number(p.compare_at_price) : null,
    })),
  };
}

export interface DealAlertSettings {
  region: string;
  district: string | null;
}

export function fetchDealAlertApi(): Promise<DealAlertSettings | null> {
  return request<DealAlertSettings | null>('/market/alert');
}

export function saveDealAlertApi(payload: {
  region: string;
  district: string;
}): Promise<DealAlertSettings> {
  return request<DealAlertSettings>('/market/alert', {
    method: 'PUT',
    body: JSON.stringify({ region: payload.region, district: payload.district || null }),
  });
}

export function deleteDealAlertApi(): Promise<void> {
  return request<void>('/market/alert', { method: 'DELETE' });
}

export function fetchMyShopsApi(): Promise<Shop[]> {
  return request<Shop[]>('/my-shops');
}

export function createShopApi(payload: {
  name: string;
  slug?: string;
  is_public?: boolean;
  region: string;
  district: string;
  category_type: string;
  channel_id?: string;
}): Promise<Shop> {
  return request<Shop>('/shops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchStorefront(slug: string): Promise<StorefrontApiResponse> {
  return request<StorefrontApiResponse>(`/shops/${encodeURIComponent(slug)}`);
}

export function saveShopThemeApi(slug: string, themeConfig: ThemeConfig): Promise<Shop> {
  return request<Shop>(`/shops/${encodeURIComponent(slug)}/theme`, {
    method: 'PUT',
    body: JSON.stringify({ theme_config: themeConfig }),
  });
}

/* ---------------- Tahrirxona ---------------- */

export interface PageEditorState {
  /** Xaridorlar ko'rib turgan dizayn. */
  theme_config: ThemeConfig;
  theme_rev: number;
  draft: { config: ThemeConfig; base_rev: number; saved_at: string } | null;
}

const editorPath = (slug: string) => `/shops/${encodeURIComponent(slug)}/editor`;

export function fetchPageEditorApi(slug: string): Promise<PageEditorState> {
  return request<PageEditorState>(editorPath(slug));
}

export function savePageDraftApi(
  slug: string,
  themeConfig: ThemeConfig,
  baseRev: number,
): Promise<PageEditorState> {
  return request<PageEditorState>(`${editorPath(slug)}/draft`, {
    method: 'PUT',
    body: JSON.stringify({ theme_config: themeConfig, base_rev: baseRev }),
  });
}

export function deletePageDraftApi(slug: string): Promise<void> {
  return request<void>(`${editorPath(slug)}/draft`, { method: 'DELETE' });
}

export function publishPageApi(
  slug: string,
  themeConfig: ThemeConfig,
  baseRev: number,
): Promise<PageEditorState> {
  return request<PageEditorState>(`${editorPath(slug)}/publish`, {
    method: 'POST',
    body: JSON.stringify({ theme_config: themeConfig, base_rev: baseRev }),
  });
}

export function updateShopApi(slug: string, patch: Partial<Shop>): Promise<Shop> {
  return request<Shop>(`/shops/${encodeURIComponent(slug)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteShopApi(slug: string): Promise<void> {
  return request<void>(`/shops/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export interface ApiOrderOut {
  id: number;
  shop_id: number;
  shop_name?: string | null;
  shop_slug?: string | null;
  order_number: number;
  subtotal_amount?: string | number;
  delivery_fee?: string | number;
  discount_amount?: string | number;
  promocode_code?: string | null;
  total_amount: string | number;
  pickup_type: 'pickup' | 'delivery';
  address?: string;
  latitude?: number;
  longitude?: number;
  delivery_time?: string;
  payment_method: 'cash' | 'card';
  customer_name: string;
  customer_phone: string;
  note?: string;
  payment_receipt_url?: string;
  status: OrderStatus;
  created_at: string;
  items: {
    id: number;
    product_id?: number;
    product_name: string;
    unit?: string;
    unit_price: string | number;
    quantity: number;
    line_total: string | number;
    discount_info?: string | null;
  }[];
}

export function mapApiOrderToUi(o: ApiOrderOut): Order {
  return {
    id: o.id,
    number: o.order_number,
    shop_id: o.shop_id,
    items: o.items.map((it) => ({
      product: {
        id: it.product_id ?? it.id,
        shop_id: o.shop_id,
        category_id: 0,
        name: it.product_name,
        price: Number(it.unit_price),
        unit: it.unit,
        is_available: true,
      },
      quantity: it.quantity,
      discount_info: it.discount_info,
    })),
    subtotal_amount: o.subtotal_amount != null ? Number(o.subtotal_amount) : undefined,
    delivery_fee: o.delivery_fee != null ? Number(o.delivery_fee) : undefined,
    discount_amount: o.discount_amount != null ? Number(o.discount_amount) : undefined,
    promocode_code: o.promocode_code,
    total: Number(o.total_amount),
    pickup_type: o.pickup_type,
    address: o.address,
    latitude: o.latitude,
    longitude: o.longitude,
    delivery_time: o.delivery_time,
    payment_method: o.payment_method,
    customer_name: o.customer_name,
    customer_phone: o.customer_phone,
    note: o.note,
    payment_receipt_url: o.payment_receipt_url,
    status: o.status,
    created_at: o.created_at,
  };
}

export function createOrderApi(
  slug: string,
  payload: {
    items: { product_id: number; quantity: number; expected_price?: number }[];
    pickup_type: 'pickup' | 'delivery';
    address?: string;
    latitude?: number;
    longitude?: number;
    delivery_time?: string;
    payment_method: 'cash' | 'card';
    customer_name: string;
    customer_phone: string;
    note?: string;
    payment_receipt_url?: string;
    promocode?: string;
  },
): Promise<ApiOrderOut & { public_token?: string | null }> {
  return request(`/shops/${encodeURIComponent(slug)}/orders`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchShopOrdersApi(slug: string): Promise<ApiOrderOut[]> {
  return request<ApiOrderOut[]>(`/shops/${encodeURIComponent(slug)}/orders`);
}

export function fetchMyOrdersApi(): Promise<ApiOrderOut[]> {
  return request<ApiOrderOut[]>('/my-orders');
}

export function updateOrderStatusApi(
  slug: string,
  orderId: number,
  status: OrderStatus,
): Promise<ApiOrderOut> {
  return request<ApiOrderOut>(`/shops/${encodeURIComponent(slug)}/orders/${orderId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function uploadMediaApi(
  file: File,
  folder = 'shops',
): Promise<{ url: string; size_bytes: number; format: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  return request('/media/upload', { method: 'POST', body: fd });
}

/* ---------------- Core Auth, Wallet, Sub-Bot & Seller CRUD ---------------- */

export interface ApiUser {
  id: number;
  telegram_id: number;
  full_name: string;
  username?: string | null;
  phone?: string | null;
  balance: string | number;
}

export interface CustomBotInfo {
  id: number;
  bot_id: number;
  bot_username: string;
  target_type: string;
  target_id: number;
  is_active: boolean;
}

export function fetchMeApi(): Promise<ApiUser> {
  return request<ApiUser>('/me');
}

export function saveContactApi(phone: string, fullName?: string): Promise<ApiUser> {
  return request<ApiUser>('/auth/contact', {
    method: 'POST',
    body: JSON.stringify({ phone, full_name: fullName }),
  });
}

export function fetchWalletApi(): Promise<{ balance: string | number; transactions: unknown[] }> {
  return request('/wallet');
}

export interface PaymentInvoiceOut {
  id: number;
  provider: string;
  amount: string | number;
  status: string;
  external_id?: string | null;
  checkout_url?: string | null;
  is_configured: boolean;
  created_at: string;
  paid_at?: string | null;
}

export function createPaymentInvoiceApi(payload: {
  provider: 'click' | 'payme';
  amount: number;
}): Promise<PaymentInvoiceOut> {
  return request<PaymentInvoiceOut>('/payments/invoices', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface QrTopupConfig {
  enabled: boolean;
  click_qr_url?: string | null;
  click_pay_url?: string | null;
  paynet_qr_url?: string | null;
  paynet_pay_url?: string | null;
  card_number?: string | null;
  card_holder?: string | null;
  admin_contact?: string | null;
}

export interface PaymentProvidersInfo {
  click: boolean;
  payme: boolean;
  shop_join_fee: number;
  pro_shop_monthly_price: number;
  qr_topup: QrTopupConfig;
}

export function fetchPaymentProvidersApi(): Promise<PaymentProvidersInfo> {
  return request<PaymentProvidersInfo>('/payments/providers');
}

export function notifyQrTopupApi(payload: {
  provider: 'click_qr' | 'paynet_qr' | 'card';
  amount: number;
}): Promise<{ ok: boolean; invoice_id?: number; notified_admins: number; message: string }> {
  return request('/payments/qr-notify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMyInvoicesApi(): Promise<PaymentInvoiceOut[]> {
  return request<PaymentInvoiceOut[]>('/payments/invoices');
}

export function upgradeShopToProApi(shopId: number): Promise<{ plan: string; joined_at?: string | null; pro_ends_at?: string | null }> {
  return request(`/subscriptions/shop/${shopId}/upgrade`, { method: 'POST' });
}

export function fetchCustomBotsApi(): Promise<CustomBotInfo[]> {
  return request<CustomBotInfo[]>('/custom-bots');
}

export function registerCustomBotApi(payload: {
  token: string;
  target_type: 'shop' | 'company';
  target_id: number;
}): Promise<CustomBotInfo> {
  return request<CustomBotInfo>('/custom-bots', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteCustomBotApi(customBotId: number): Promise<void> {
  return request<void>(`/custom-bots/${customBotId}`, {
    method: 'DELETE',
  });
}

export function createCategoryApi(
  slug: string,
  payload: { name: string; emoji?: string; sort_order?: number },
): Promise<Category> {
  return request<Category>(`/shops/${encodeURIComponent(slug)}/categories`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteCategoryApi(slug: string, categoryId: number): Promise<void> {
  return request<void>(`/shops/${encodeURIComponent(slug)}/categories/${categoryId}`, {
    method: 'DELETE',
  });
}

export function createProductApi(
  slug: string,
  payload: {
    category_id?: number | null;
    name: string;
    description?: string | null;
    price: number;
    compare_at_price?: number | null;
    discount_reason?: DiscountReason | null;
    discount_note?: string | null;
    discount_ends_on?: string | null;
    expires_on?: string | null;
    unit?: string | null;
    image_url?: string | null;
    image_urls?: string[] | null;
    emoji?: string | null;
    is_available?: boolean;
  },
): Promise<Product> {
  return request<Product>(`/shops/${encodeURIComponent(slug)}/products`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateProductApi(
  slug: string,
  productId: number,
  payload: Partial<Product>,
): Promise<Product> {
  return request<Product>(`/shops/${encodeURIComponent(slug)}/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteProductApi(slug: string, productId: number): Promise<void> {
  return request<void>(`/shops/${encodeURIComponent(slug)}/products/${productId}`, {
    method: 'DELETE',
  });
}

/* ---------------- Stage 3: Analytics, Promocodes, Broadcast, Staff ---------------- */

export interface AnalyticsDailyPoint {
  date: string;
  orders_count: number;
  revenue: string | number;
}

export interface AnalyticsTopProduct {
  product_id?: number | null;
  product_name: string;
  quantity: number;
  revenue: string | number;
}

export interface ShopAnalyticsOut {
  period: '7d' | '30d';
  total_revenue: string | number;
  orders_count: number;
  completed_orders_count: number;
  cancelled_orders_count: number;
  cancelled_rate: number;
  average_check: string | number;
  daily: AnalyticsDailyPoint[];
  top_products: AnalyticsTopProduct[];
}

export function fetchShopAnalyticsApi(
  slug: string,
  period: '7d' | '30d' = '7d',
): Promise<ShopAnalyticsOut> {
  return request<ShopAnalyticsOut>(
    `/shops/${encodeURIComponent(slug)}/analytics?period=${period}`,
  );
}

export interface PromocodeItem {
  id: number;
  shop_id: number;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: string | number;
  min_order_amount: string | number;
  max_uses?: number | null;
  uses_count: number;
  expires_at?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PromocodeValidateResult {
  valid: boolean;
  code: string;
  discount_type?: 'percent' | 'fixed' | null;
  discount_value?: string | number | null;
  discount_amount: string | number;
  message: string;
}

export function fetchPromocodesApi(slug: string): Promise<PromocodeItem[]> {
  return request<PromocodeItem[]>(`/shops/${encodeURIComponent(slug)}/promocodes`);
}

export function createPromocodeApi(
  slug: string,
  payload: {
    code: string;
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    min_order_amount?: number;
    max_uses?: number | null;
    expires_at?: string | null;
    is_active?: boolean;
  },
): Promise<PromocodeItem> {
  return request<PromocodeItem>(`/shops/${encodeURIComponent(slug)}/promocodes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePromocodeApi(
  slug: string,
  promoId: number,
  payload: Partial<{
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    min_order_amount: number;
    max_uses: number | null;
    expires_at: string | null;
    is_active: boolean;
  }>,
): Promise<PromocodeItem> {
  return request<PromocodeItem>(`/shops/${encodeURIComponent(slug)}/promocodes/${promoId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deletePromocodeApi(slug: string, promoId: number): Promise<void> {
  return request<void>(`/shops/${encodeURIComponent(slug)}/promocodes/${promoId}`, {
    method: 'DELETE',
  });
}

export function validatePromocodeApi(
  slug: string,
  code: string,
  subtotal: number,
): Promise<PromocodeValidateResult> {
  return request<PromocodeValidateResult>(
    `/shops/${encodeURIComponent(slug)}/promocodes/validate`,
    {
      method: 'POST',
      body: JSON.stringify({ code, subtotal }),
    },
  );
}

export interface ShopCustomerItem {
  user_id?: number | null;
  telegram_id?: number | null;
  name: string;
  phone: string;
  orders_count: number;
  total_spent: string | number;
  last_order_at: string;
  can_message: boolean;
}

export function fetchShopCustomersApi(slug: string): Promise<ShopCustomerItem[]> {
  return request<ShopCustomerItem[]>(`/shops/${encodeURIComponent(slug)}/customers`);
}

export function testShopChannelApi(
  slug: string,
  channelId: string,
): Promise<{ ok: boolean; message: string }> {
  return request(`/shops/${encodeURIComponent(slug)}/channel/test`, {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId }),
  });
}

export function sendShopBroadcastApi(
  slug: string,
  message: string,
): Promise<{ total_recipients: number; sent_count: number; failed_count: number }> {
  return request(`/shops/${encodeURIComponent(slug)}/broadcast`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export interface ShopStaffItem {
  id: number;
  shop_id: number;
  user_id: number;
  telegram_id: number;
  full_name: string;
  username?: string | null;
  role: 'manager' | 'operator';
  created_at: string;
}

export function fetchShopStaffApi(slug: string): Promise<ShopStaffItem[]> {
  return request<ShopStaffItem[]>(`/shops/${encodeURIComponent(slug)}/staff`);
}

export function addShopStaffApi(
  slug: string,
  telegram_id: number,
  role: 'manager' | 'operator',
): Promise<ShopStaffItem> {
  return request<ShopStaffItem>(`/shops/${encodeURIComponent(slug)}/staff`, {
    method: 'POST',
    body: JSON.stringify({ telegram_id, role }),
  });
}

export function removeShopStaffApi(slug: string, staffId: number): Promise<void> {
  return request<void>(`/shops/${encodeURIComponent(slug)}/staff/${staffId}`, {
    method: 'DELETE',
  });
}

/* ---------------- Stage 4: Super-Admin Panel ---------------- */

export interface AdminStatsOut {
  total_users: number;
  total_shops: number;
  public_shops: number;
  active_pro_shops: number;
  active_trial_shops: number;
  total_orders: number;
  total_gmv: string | number;
  active_custom_bots: number;
}

export interface AdminShopRow {
  id: number;
  slug: string;
  name: string;
  is_public: boolean;
  region: string;
  district: string;
  category_type: string;
  owner_id: number;
  owner_telegram_id: number;
  owner_name: string;
  effective_plan: string;
  products_count: number;
  orders_count: number;
  created_at: string;
}

export interface AdminAuditTx {
  id: number;
  user_id: number;
  telegram_id: number;
  user_name: string;
  amount: string | number;
  tx_type: string;
  description: string;
  reference_id?: string | null;
  created_at: string;
}

export function fetchAdminStatsApi(): Promise<AdminStatsOut> {
  return request<AdminStatsOut>('/admin/stats');
}

export function fetchAdminShopsApi(q?: string): Promise<AdminShopRow[]> {
  const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  return request<AdminShopRow[]>(`/admin/shops${qs}`);
}

export function adminSetShopVisibilityApi(
  shopId: number,
  is_public: boolean,
  reason?: string,
): Promise<AdminShopRow> {
  return request<AdminShopRow>(`/admin/shops/${shopId}/visibility`, {
    method: 'PATCH',
    body: JSON.stringify({ is_public, reason }),
  });
}

export function adminManualTopupApi(payload: {
  telegram_id: number;
  amount: number;
  reason: string;
}): Promise<AdminAuditTx> {
  return request<AdminAuditTx>('/admin/wallet/topup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminAuditLogsApi(): Promise<AdminAuditTx[]> {
  return request<AdminAuditTx[]>('/admin/audit-logs');
}

/* ---------------- Funksiyalarni yoqish / o'chirish ---------------- */

export type FeatureMode = 'off' | 'admin' | 'all';

export interface AdminFeatureRow {
  key: string;
  name: string;
  description: string;
  mode: FeatureMode;
}

export function fetchEnabledFeaturesApi(): Promise<string[]> {
  return request<string[]>('/features');
}

export function fetchAdminFeaturesApi(): Promise<AdminFeatureRow[]> {
  return request<AdminFeatureRow[]>('/admin/features');
}

export function adminSetFeatureModeApi(key: string, mode: FeatureMode): Promise<AdminFeatureRow> {
  return request<AdminFeatureRow>(`/admin/features/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ mode }),
  });
}

/* ---------------- Nasiya daftari ---------------- */

export type DebtEntryKind = 'debt' | 'payment';

export interface DebtorItem {
  id: number;
  name: string;
  phone?: string | null;
  balance: string | number;
  overdue_amount: string | number;
  next_due_date?: string | null;
  last_entry_at?: string | null;
  credit_limit?: string | number | null;
  telegram_linked?: boolean;
}

export interface DebtEntryItem {
  id: number;
  kind: DebtEntryKind;
  amount: string | number;
  note?: string | null;
  due_date?: string | null;
  /** Mijozning Telegramdagi javobi. */
  customer_status?: 'confirmed' | 'disputed' | null;
  created_at: string;
  created_by?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
}

export interface DebtSummary {
  total_balance: string | number;
  overdue_amount: string | number;
  active_debtors: number;
  debtors: DebtorItem[];
  /** Qo'shimcha imkoniyatlar (PRO yoki sinov davri) ochiqmi. */
  pro_active: boolean;
}

export interface DebtorDetail {
  debtor: DebtorItem;
  entries: DebtEntryItem[];
}

const debtsPath = (slug: string) => `/shops/${encodeURIComponent(slug)}/debts`;

export function fetchDebtsApi(slug: string): Promise<DebtSummary> {
  return request<DebtSummary>(debtsPath(slug));
}

export function fetchDebtorApi(slug: string, debtorId: number): Promise<DebtorDetail> {
  return request<DebtorDetail>(`${debtsPath(slug)}/debtors/${debtorId}`);
}

export function saveDebtorApi(
  slug: string,
  payload: { name: string; phone: string | null; credit_limit?: number | null },
  debtorId?: number,
): Promise<DebtorDetail> {
  return request<DebtorDetail>(
    `${debtsPath(slug)}/debtors${debtorId === undefined ? '' : `/${debtorId}`}`,
    { method: debtorId === undefined ? 'POST' : 'PUT', body: JSON.stringify(payload) },
  );
}

export function addDebtEntryApi(
  slug: string,
  debtorId: number,
  payload: {
    kind: DebtEntryKind;
    amount: number;
    note: string | null;
    due_date: string | null;
    request_id: string;
  },
): Promise<DebtorDetail> {
  return request<DebtorDetail>(`${debtsPath(slug)}/debtors/${debtorId}/entries`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function cancelDebtEntryApi(slug: string, entryId: number): Promise<DebtorDetail> {
  return request<DebtorDetail>(`${debtsPath(slug)}/entries/${entryId}/cancel`, { method: 'POST' });
}

export function createDebtInviteApi(slug: string, debtorId: number): Promise<{ link: string }> {
  return request<{ link: string }>(`${debtsPath(slug)}/debtors/${debtorId}/invite`, {
    method: 'POST',
  });
}

export function unlinkDebtorApi(slug: string, debtorId: number): Promise<DebtorDetail> {
  return request<DebtorDetail>(`${debtsPath(slug)}/debtors/${debtorId}/telegram`, {
    method: 'DELETE',
  });
}

/** Nasiyaga o'tkazilgan buyurtmalar ID lari. */
export function fetchLedgerOrdersApi(
  slug: string,
): Promise<{ order_ids: number[]; can_add: boolean }> {
  return request<{ order_ids: number[]; can_add: boolean }>(`${debtsPath(slug)}/orders`);
}

export function addOrderToLedgerApi(
  slug: string,
  orderId: number,
  dueDate: string | null,
): Promise<DebtorDetail> {
  return request<DebtorDetail>(`${debtsPath(slug)}/orders/${orderId}`, {
    method: 'POST',
    body: JSON.stringify({ due_date: dueDate }),
  });
}

/** Excel faylni foydalanuvchining bot bilan chatiga yuboradi. */
export function exportDebtsApi(slug: string): Promise<void> {
  return request<void>(`${debtsPath(slug)}/export`, { method: 'POST' });
}

/* ---------------- O'z domeni ---------------- */

export interface ShopDomainInfo {
  domain: string;
  is_verified: boolean;
  records: { type: 'A' | 'TXT'; name: string; value: string }[];
  problems: string[];
}

const domainPath = (slug: string) => `/shops/${encodeURIComponent(slug)}/domain`;

export function fetchShopDomainApi(slug: string): Promise<ShopDomainInfo | null> {
  return request<ShopDomainInfo | null>(domainPath(slug));
}

export function saveShopDomainApi(slug: string, domain: string): Promise<ShopDomainInfo> {
  return request<ShopDomainInfo>(domainPath(slug), {
    method: 'PUT',
    body: JSON.stringify({ domain }),
  });
}

export function verifyShopDomainApi(slug: string): Promise<ShopDomainInfo> {
  return request<ShopDomainInfo>(`${domainPath(slug)}/verify`, { method: 'POST' });
}

export function deleteShopDomainApi(slug: string): Promise<void> {
  return request<void>(domainPath(slug), { method: 'DELETE' });
}

export type TrackedOrder = Pick<
  ApiOrderOut,
  'order_number' | 'status' | 'created_at' | 'pickup_type' | 'payment_method' | 'total_amount' | 'items'
> & { delivery_fee: string | number; discount_amount: string | number };

/** Telegramsiz xaridorning buyurtmasi, maxfiy havola orqali. */
export function trackOrderApi(token: string): Promise<TrackedOrder> {
  return request<TrackedOrder>(`/orders/track/${encodeURIComponent(token)}`);
}
