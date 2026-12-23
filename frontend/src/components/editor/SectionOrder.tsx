import { EyeIcon, EyeOffIcon } from '@/components/ui/icons';
import { findBlock, getBlockIssue, getSectionLabel, type PageLayout } from '@/data/shopBlocks';
import type { Product, SectionId, ShopBlock } from '@/types';
import { SortableList, SortableRow } from './SortableList';

/** Ochiq sahifadagi bo'limlar ro'yxati: nomi bosilsa, sahifada ochiladi. */
export function SectionOrder({
  layout,
  blocks,
  products,
  selected,
  onSelect,
  onMove,
  onToggle,
}: {
  layout: PageLayout;
  blocks: ShopBlock[];
  products: Product[];
  selected: SectionId | null;
  onSelect: (id: SectionId) => void;
  onMove: (from: number, to: number) => void;
  onToggle: (id: SectionId) => void;
}) {
  return (
    <SortableList
      onMove={onMove}
      items={layout.order.map((id) => {
        const block = findBlock(blocks, id);
        const label = getSectionLabel(id, block);
        const hidden = layout.hidden.includes(id);
        return {
          id,
          label,
          selected: selected === id,
          content: (
            <SortableRow
              label={label}
              issue={block ? getBlockIssue(block, products) : null}
              hidden={hidden}
              toggleLabel={`${label}: ${hidden ? "ko'rsatish" : 'yashirish'}`}
              toggleIcon={hidden ? <EyeOffIcon /> : <EyeIcon />}
              onSelect={() => onSelect(id)}
              onToggle={() => onToggle(id)}
            />
          ),
        };
      })}
    />
  );
}
