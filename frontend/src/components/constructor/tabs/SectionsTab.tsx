import { ChevronDownIcon, ChevronUpIcon, EyeIcon, EyeOffIcon } from '@/components/ui/icons';
import type { SectionKey, ThemeConfig } from '@/types';

const sectionLabels: Record<SectionKey, string> = {
  hero: 'Sarlavha (Hero)',
  announcement: "E'lon",
  promos: 'Aksiyalar',
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  info: "Ma'lumotnoma",
  footer: 'Footer',
};

export interface SectionsTabProps {
  theme: ThemeConfig;
  toggleSection: (key: SectionKey) => void;
  moveSection: (idx: number, dir: -1 | 1) => void;
}

export function SectionsTab({ theme, toggleSection, moveSection }: SectionsTabProps) {
  return (
    <>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Vitrindagi bo'limlarni yoqib-o'chiring yoki joylashuv tartibini o'zgartiring.
                </p>
                <div className="space-y-2">
                  {theme.sections_order.map((key, i) => {
                    const isHidden = (theme.sections_hidden ?? []).includes(key);
                    return (
                      <div
                        key={key}
                        className={`flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5 transition ${
                          isHidden ? 'opacity-50' : ''
                        }`}
                      >
                        <span className="grid h-6 w-6 place-items-center rounded-lg bg-white/5 font-mono text-xs font-bold text-zinc-400">
                          {i + 1}
                        </span>
                        <span className="flex-1 text-sm font-semibold">{sectionLabels[key]}</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => toggleSection(key)}
                            className={`grid h-8 w-8 place-items-center rounded-lg border border-white/10 transition ${
                              isHidden
                                ? 'text-zinc-500 hover:text-zinc-300'
                                : 'text-emerald-400 hover:bg-emerald-500/10'
                            }`}
                            aria-label={isHidden ? 'Yoqish' : "O'chirish"}
                            title={isHidden ? 'Yoqish' : "O'chirish"}
                          >
                            {isHidden ? <EyeOffIcon className="text-sm" /> : <EyeIcon className="text-sm" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSection(i, -1)}
                            disabled={i === 0}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25"
                            aria-label="Yuqoriga"
                          >
                            <ChevronUpIcon className="text-sm" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSection(i, 1)}
                            disabled={i === theme.sections_order.length - 1}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25"
                            aria-label="Pastga"
                          >
                            <ChevronDownIcon className="text-sm" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
    </>
  );
}
