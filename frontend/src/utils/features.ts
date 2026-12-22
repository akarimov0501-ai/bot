import { useEffect, useState } from 'react';
import { fetchEnabledFeaturesApi } from '@/api/client';

let cached: Promise<Set<string>> | null = null;

function loadFeatures(): Promise<Set<string>> {
  if (!cached) {
    cached = fetchEnabledFeaturesApi()
      .then((keys) => new Set(keys))
      .catch(() => {
        // Xatolikda funksiya yopiq qoladi, keyingi komponent qayta so'rab ko'radi
        cached = null;
        return new Set<string>();
      });
  }
  return cached;
}

/** Super-Admin holatni o'zgartirganda chaqiriladi. */
export function resetFeatureCache(): void {
  cached = null;
}

/** Funksiya joriy foydalanuvchi uchun yoqilganmi. Javob kelguncha `false`. */
export function useFeature(key: string): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    loadFeatures().then((features) => {
      if (active) setEnabled(features.has(key));
    });
    return () => {
      active = false;
    };
  }, [key]);

  return enabled;
}
