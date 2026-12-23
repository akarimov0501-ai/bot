import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { GripIcon } from '@/components/ui/icons';

/** Qator balandligi doimiy: surilgan masofadan yangi o'rin shu bilan hisoblanadi. */
const ROW = 52;

export interface SortableItem {
  id: string;
  label: string;
  selected: boolean;
  /** Tutqichdan keyingi qism: nomi va o'ngdagi tugmalar. */
  content: ReactNode;
}

/** Tutqichidan barmoq bilan yoki klaviatura strelkalari bilan suriladigan ro'yxat. */
export function SortableList({
  items,
  onMove,
}: {
  items: SortableItem[];
  onMove: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const startY = useRef(0);
  const target = drag
    ? Math.min(items.length - 1, Math.max(0, drag.from + Math.round(drag.dy / ROW)))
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
      {items.map(({ id, label, selected, content }, i) => {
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
              } ${selected ? 'border-[#2AA3AD]' : 'border-white/10'}`}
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
                  if (items[i + dir]) onMove(i, i + dir);
                }}
                style={{ touchAction: 'none' }}
                className="grid h-full w-11 shrink-0 cursor-grab place-items-center text-lg text-zinc-400 active:cursor-grabbing"
              >
                <GripIcon />
              </button>
              {content}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Qatorning bosiladigan nomi va ko'zcha tugmasi. */
export function SortableRow({
  label,
  issue,
  hidden,
  toggleLabel,
  onSelect,
  onToggle,
  toggleIcon,
}: {
  label: string;
  issue: string | null;
  hidden: boolean;
  toggleLabel: string;
  onSelect: () => void;
  onToggle: () => void;
  toggleIcon: ReactNode;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onSelect}
        className={`h-full min-w-0 flex-1 text-left ${hidden ? 'opacity-50' : ''}`}
      >
        <span className="block truncate text-sm font-semibold">{label}</span>
        {issue && <span className="block truncate text-xs text-amber-300">{issue}</span>}
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={toggleLabel}
        className={`grid h-full w-11 shrink-0 place-items-center ${
          hidden ? 'text-zinc-500' : 'text-emerald-400'
        }`}
      >
        {toggleIcon}
      </button>
    </>
  );
}
