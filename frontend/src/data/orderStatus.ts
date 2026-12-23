import type { OrderStatus } from '@/types';

/** Xaridorga ko'rinadigan buyurtma holatlari. */
export const statusMeta: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Yangi', className: 'bg-[#102542] text-[#EEF2F5] border-[#102542]' },
  accepted: { label: 'Qabul qilindi', className: 'bg-[#D7E5E2] text-[#102542] border-[#1A6B72]/30' },
  preparing: { label: 'Tayyorlanmoqda', className: 'bg-[#C98A2C]/15 text-[#8A5A10] border-[#C98A2C]/40' },
  on_the_way: { label: "Yo'lda", className: 'bg-[#1A6B72]/15 text-[#1A6B72] border-[#1A6B72]/35' },
  completed: { label: 'Yakunlandi', className: 'bg-[#1A6B72] text-white border-[#1A6B72]' },
  cancelled: { label: 'Bekor qilindi', className: 'bg-[#B85D3B]/12 text-[#8C3B1E] border-[#B85D3B]/35' },
};
