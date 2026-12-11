import { getCurrentUser, getInitData } from '@/sdk/telegram';
import type { Category, Order, OrderStatus, Product, Shop, ThemeConfig } from '@/types';

const API_BASE = '/api/v1';

function buildAuthHeader(): string {
  const initData = getInitData();
  if (initData) {
    return `tma ${initData}`;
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
    headers.set('Authorization', buildAuthHeader());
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
  order_number: number;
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
    })),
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
    items: { product_id: number; quantity: number }[];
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
  },
): Promise<ApiOrderOut> {
  return request<ApiOrderOut>(`/shops/${encodeURIComponent(slug)}/orders`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchShopOrdersApi(slug: string): Promise<ApiOrderOut[]> {
  return request<ApiOrderOut[]>(`/shops/${encodeURIComponent(slug)}/orders`);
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

export function upgradeShopToProApi(shopId: number): Promise<{ plan: string; pro_ends_at?: string }> {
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
    unit?: string | null;
    image_url?: string | null;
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

/* ---------------- Modul B: Sex ERP ---------------- */

export interface ErpCompany {
  id: number;
  owner_id: number;
  name: string;
  industry_type: 'poyabzal' | 'tikuv' | 'mebel' | 'erkin';
  channel_id?: string | null;
  daily_report_hour: number;
  created_at: string;
}

export interface ErpStage {
  id: number;
  company_id: number;
  name: string;
  sort_order: number;
  rate_per_unit: string | number;
  is_active: boolean;
}

export interface ErpMember {
  id: number;
  company_id: number;
  full_name: string;
  role: 'owner' | 'brigadir' | 'usta';
  phone?: string | null;
}

export interface ErpWorkLog {
  id: number;
  company_id: number;
  member_id: number;
  stage_id?: number | null;
  quantity: number;
  unit_rate?: string | number | null;
  total_pay?: string | number | null;
  note?: string | null;
  editable_until: string;
  created_at: string;
}

export interface ErpDashboard {
  company: ErpCompany;
  role: 'owner' | 'brigadir' | 'usta';
  effective_plan: string;
  today_quantity: number;
  today_payroll?: string | number | null;
  today_advances?: string | number | null;
  today_estimated_profit?: string | number | null;
  my_earnings?: string | number | null;
  my_advances?: string | number | null;
  low_stock_count: number;
}

export function fetchErpCompanies(): Promise<ErpCompany[]> {
  return request<ErpCompany[]>('/erp/companies');
}

export function createErpCompany(payload: {
  name: string;
  industry_type: 'poyabzal' | 'tikuv' | 'mebel' | 'erkin';
  channel_id?: string;
}): Promise<ErpCompany> {
  return request<ErpCompany>('/erp/companies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchErpDashboard(companyId: number): Promise<ErpDashboard> {
  return request<ErpDashboard>(`/erp/companies/${companyId}/dashboard`);
}

export function fetchErpStages(companyId: number): Promise<ErpStage[]> {
  return request<ErpStage[]>(`/erp/companies/${companyId}/stages`);
}

export function fetchErpMembers(companyId: number): Promise<ErpMember[]> {
  return request<ErpMember[]>(`/erp/companies/${companyId}/members`);
}

export function addErpMember(
  companyId: number,
  payload: { full_name: string; role: 'owner' | 'brigadir' | 'usta'; phone?: string },
): Promise<ErpMember> {
  return request<ErpMember>(`/erp/companies/${companyId}/members`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchErpWorkLogs(companyId: number): Promise<ErpWorkLog[]> {
  return request<ErpWorkLog[]>(`/erp/companies/${companyId}/work-logs`);
}

export function createErpWorkLog(
  companyId: number,
  payload: { member_id?: number; stage_id?: number; quantity: number; note?: string },
): Promise<ErpWorkLog> {
  return request<ErpWorkLog>(`/erp/companies/${companyId}/work-logs`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function editErpWorkLog(
  companyId: number,
  logId: number,
  payload: { quantity?: number; note?: string },
): Promise<ErpWorkLog> {
  return request<ErpWorkLog>(`/erp/companies/${companyId}/work-logs/${logId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/* ---------------- Modul D: Futbol Ligasi ---------------- */

export interface League {
  id: number;
  owner_id: number;
  name: string;
  season: string;
  region?: string | null;
  channel_id?: string | null;
  status: string;
}

export interface LeagueTeam {
  id: number;
  league_id: number;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  points: number;
}

export interface LeaguePlayer {
  id: number;
  team_id: number;
  full_name: string;
  shirt_number?: number | null;
  goals: number;
}

export interface LeagueMatch {
  id: number;
  league_id: number;
  round_number: number;
  home_team_id: number;
  away_team_id: number;
  home_score?: number | null;
  away_score?: number | null;
  status: 'scheduled' | 'finished';
}

export interface LeagueDetail {
  league: League;
  standings: LeagueTeam[];
  matches: LeagueMatch[];
  players: LeaguePlayer[];
}

export function fetchLeagues(): Promise<League[]> {
  return request<League[]>('/liga/leagues');
}

export function createLeague(payload: {
  name: string;
  season: string;
  region?: string;
  channel_id?: string;
}): Promise<League> {
  return request<League>('/liga/leagues', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchLeagueDetail(leagueId: number): Promise<LeagueDetail> {
  return request<LeagueDetail>(`/liga/leagues/${leagueId}`);
}

export function addLeagueTeam(leagueId: number, name: string): Promise<LeagueTeam> {
  return request<LeagueTeam>(`/liga/leagues/${leagueId}/teams`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function addLeaguePlayer(
  leagueId: number,
  payload: { team_id: number; full_name: string; shirt_number?: number },
): Promise<LeaguePlayer> {
  return request<LeaguePlayer>(`/liga/leagues/${leagueId}/players`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function generateLeagueDraw(leagueId: number): Promise<LeagueMatch[]> {
  return request<LeagueMatch[]>(`/liga/leagues/${leagueId}/generate-draw`, {
    method: 'POST',
  });
}

export function submitMatchResult(
  matchId: number,
  payload: { home_score: number; away_score: number; scorers: { player_id: number; goals: number }[] },
): Promise<LeagueMatch> {
  return request<LeagueMatch>(`/liga/matches/${matchId}/result`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
