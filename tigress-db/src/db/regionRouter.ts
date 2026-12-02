/**
 * Decides which regional database a user's data belongs to.
 */
import { DEFAULT_REGION, REGIONS, type RegionCode } from '../config.js';

const countryToRegion = new Map<string, RegionCode>();
for (const region of REGIONS) {
  for (const country of region.countries) countryToRegion.set(country, region.code);
}

export function regionForCountry(country: string): RegionCode {
  return countryToRegion.get(country.trim().toUpperCase()) ?? DEFAULT_REGION;
}

export function isRegionCode(value: string): value is RegionCode {
  return REGIONS.some((r) => r.code === value);
}
