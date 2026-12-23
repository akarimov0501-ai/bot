import type { ReactNode } from 'react';
import { EyeOffIcon, PlusIcon } from '@/components/ui/icons';

function InsertButton({ position, onClick }: { position: 'top' | 'bottom'; onClick: () => void }) {
  return (
    <button
      type="button"
      data-edit-control
      onClick={onClick}
      aria-label={position === 'top' ? 'Tepasiga blok qo‘shish' : 'Pastiga blok qo‘shish'}
      className={`absolute left-1/2 z-40 grid h-11 w-11 -translate-x-1/2 place-items-center rounded-full border-2 border-white bg-[#1A6B72] text-lg text-white shadow-lg ${
        position === 'top' ? 'top-0 -translate-y-1/2' : 'bottom-0 translate-y-1/2'
      }`}
    >
      <PlusIcon />
    </button>
  );
}

/** Sahifadagi bitta bo'lim atrofidagi ramka: bosilsa tanlanadi, ichidagi tugmalar ishlamaydi. */
export function SectionFrame({
  id,
  label,
  selected,
  hidden,
  issue,
  canInsert,
  onSelect,
  onOpenSettings,
  onInsert,
  children,
}: {
  id: string;
  label: string;
  selected: boolean;
  hidden: boolean;
  issue: string | null;
  canInsert: boolean;
  onSelect: () => void;
  onOpenSettings: () => void;
  onInsert: (offset: 0 | 1) => void;
  children: ReactNode;
}) {
  return (
    <div
      id={`section-${id}`}
      data-section={id}
      onClickCapture={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-edit-control]')) return;
        // Havola ochilmasin, savat va filtr tugmalari ishlamasin
        e.preventDefault();
        e.stopPropagation();
        onSelect();
        // Rasm, bo'sh joy yoki tanlab bo'lingan bo'lim bosilsa, sozlamasi ochiladi
        const wantsSettings =
          target.closest('[data-open-settings], img') ||
          (selected && !target.closest('.editable-text'));
        if (wantsSettings) onOpenSettings();
      }}
      className={`relative min-h-[44px] cursor-pointer pb-1 ${
        selected
          ? 'z-10 outline outline-2 -outline-offset-2 outline-[#2AA3AD]'
          : 'hover:outline hover:outline-1 hover:-outline-offset-1 hover:outline-[#2AA3AD]/70'
      }`}
    >
      <div className={hidden ? 'opacity-35' : ''}>{children}</div>
      {(hidden || issue) && (
        // Oqimda turadi: sarlavhani ham, "+" tugmalarini ham to'smasin
        <div className="pointer-events-none mb-7 mt-2 flex justify-center px-4">
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-1 text-xs font-semibold text-amber-200">
            <EyeOffIcon />
            {hidden ? 'Yashirilgan' : `Xaridorga ko'rinmaydi: ${issue}`}
          </span>
        </div>
      )}
      {selected && (
        <>
          <span className="pointer-events-none absolute left-0 top-0 z-30 max-w-[45%] truncate rounded-br-lg bg-[#1A6B72] px-2 py-1 text-xs font-bold text-white">
            {label}
          </span>
          {canInsert && id !== 'hero' && <InsertButton position="top" onClick={() => onInsert(0)} />}
          {canInsert && <InsertButton position="bottom" onClick={() => onInsert(1)} />}
        </>
      )}
    </div>
  );
}
