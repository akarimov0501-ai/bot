import { UZ_REGIONS, getDistrictsForRegion } from '@/data/constants';

export const fieldClass =
  'min-h-[44px] w-full min-w-0 rounded-md border border-platform-border bg-platform-surface px-3 py-2.5 text-base text-platform-ink placeholder:text-platform-muted/75 focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 disabled:opacity-60 sm:text-sm';

export function RegionSelects({
  region,
  district,
  onChange,
  emptyRegion = 'Barcha viloyatlar',
  className = '',
}: {
  region: string;
  district: string;
  onChange: (region: string, district: string) => void;
  emptyRegion?: string;
  className?: string;
}) {
  return (
    <>
      <select
        value={region}
        onChange={(e) => onChange(e.target.value, '')}
        aria-label="Viloyat"
        className={`${fieldClass} ${className}`}
      >
        <option value="">{emptyRegion}</option>
        {UZ_REGIONS.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <select
        value={district}
        onChange={(e) => onChange(region, e.target.value)}
        disabled={!region}
        aria-label="Shahar yoki tuman"
        className={`${fieldClass} ${className}`}
      >
        <option value="">Barcha tumanlar</option>
        {(region ? getDistrictsForRegion(region) : []).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </>
  );
}
