import { useRef, useState, type PointerEvent } from 'react';
import { EyeIcon, EyeOffIcon, GripIcon } from '@/components/ui/icons';
import { findBlock, getBlockIssue, getSectionLabel } from '@/data/shopBlocks';
import type { Product, SectionId, ThemeConfig } from '@/types';

/** Qator balandligi doimiy: surilgan masofadan yangi o'rin shu bilan hisoblanadi. */
const ROW = 52;

/** Bo'limlar ro'yxati: tutqichidan surib joylashtiriladi, nomi bosilsa sahifada ochiladi. */
export function SectionOrder({
  config,
  products,
  selected,
  onSelect,
  onMove,
  onToggle,
}: {
  config: ThemeConfig;
  products: Product[];
  selected: SectionId | null;
  onSelect: (id: SectionId) => void;
  onMove: (from: number, to: number) => void;
  onToggle: (id: SectionId) => void;
}) {
  const order = config.sections_order;
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const startY = useRef(0);
  const target = drag
    ? Math.min(order.length - 1, Math.max(0, drag.from + Math.round(drag.dy / ROW)))
    : -1;

  const offsetFor = (index: number): number => {
    if (!drag) return 0;
    if (index === drag.from) return drag.dy;
    if (index > drag.from && index <= target) return -ROW;
    if (index < drag.from && index >= target) return ROW;
    return 0;
  };

  const startDrag = (e: PointerEvent, from: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startY.current = e.clientY;
    setDrag({ from, dy: 0 });
  };

  return (
    <ul className="select-none">
      {order.map((id, i) => {
        const block = findBlock(config.blocks, id);
        const label = getSectionLabel(id, block);
        const hidden = config.sections_hidden?.includes(id) ?? false;
        const issue = block && getBlockIssue(block, products);
        const dragging = drag?.from === i;
        return (
          <li
            key={id}
            style={{ height: ROW, transform: `translateY(${offsetFor(i)}px)` }}
            className={`relative pb-1.5 ${
              dragging ? 'z-10' : drag ? 'transition-transform duration-150' : ''
            }`}
          >
            <div
              className={`flex h-full items-center rounded-xl border ${
                dragging ? 'bg-zinc-800 shadow-xl' : 'bg-zinc-950/60'
              } ${selected === id ? 'border-[#2AA3AD]' : 'border-white/10'}`}
            >
              <button
                type="button"
                aria-label={`${label}: joyini o'zgartirish. Yuqoriga va pastga tugmalari bilan suring`}
                onPointerDown={(e) => startDrag(e, i)}
                onPointerMove={(e) => {
                  if (dragging) setDrag({ from: i, dy: e.clientY - startY.current });
                }}
                onPointerUp={() => {
                  if (dragging) onMove(i, target);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                  if (!dir) return;
                  e.preventDefault();
                  if (order[i + dir]) onMove(i, i + dir);
                }}
                style={{ touchAction: 'none' }}
                className="grid h-full w-11 shrink-0 cursor-grab place-items-center text-lg text-zinc-400 active:cursor-grabbing"
              >
                <GripIcon />
              </button>
              <button
                type="button"
                onClick={() => onSelect(id)}
                className={`h-full min-w-0 flex-1 text-left ${hidden ? 'opacity-50' : ''}`}
              >
                <span className="block truncate text-sm font-semibold">{label}</span>
                {issue && <span className="block truncate text-xs text-amber-300">{issue}</span>}
              </button>
              <button
                type="button"
                onClick={() => onToggle(id)}
                aria-label={`${label}: ${hidden ? "ko'rsatish" : 'yashirish'}`}
                className={`grid h-full w-11 shrink-0 place-items-center ${
                  hidden ? 'text-zinc-500' : 'text-emerald-400'
                }`}
              >
                {hidden ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
