/** Buyurtmadagi mahsulot ostida: u qanday sabab bilan arzon sotilgani. */
export function OrderItemDiscount({ text }: { text?: string | null }) {
  if (!text) return null;
  return <p className="mt-0.5 break-words text-xs text-[#465A73]">Arzon sababi: {text}</p>;
}
