import { blockTypes } from '@/data/shopBlocks';
import type { BlockType } from '@/types';

export function BlockPicker({ onPick }: { onPick: (type: BlockType) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {blockTypes.map((t) => (
        <button
          key={t.type}
          type="button"
          onClick={() => onPick(t.type)}
          className="rounded-xl border border-white/10 bg-zinc-900 p-3 text-left transition hover:border-[#2AA3AD]"
        >
          <span className="block text-sm font-bold leading-snug text-zinc-100">{t.name}</span>
          <span className="mt-1 block text-xs leading-snug text-zinc-400">{t.hint}</span>
        </button>
      ))}
    </div>
  );
}
