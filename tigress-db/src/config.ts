/**
 * Central configuration: which regions exist, which countries belong to which
 * region, and how to connect to every database.
 *
 * Values come from environment variables (see .env.example), with defaults that
 * match a fresh local PostgreSQL install.
 */
import 'dotenv/config';

export type RegionCode = 'eu' | 'asia' | 'me';

export interface RegionDefinition {
  code: RegionCode;
  name: string;
  countries: readonly string[];
}

export const REGIONS: readonly RegionDefinition[] = [
  {
    code: 'eu',
    name: 'Europe',
    countries: [
      'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
      'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
      'IS', 'LI', 'NO', 'CH', 'GB', 'UA', 'MD', 'RS', 'BA', 'ME', 'MK', 'AL',
    ],
  },
  {
    code: 'asia',
    name: 'Asia',
    countries: [
      'AF', 'IN', 'PK', 'BD', 'NP', 'LK', 'BT', 'MV', 'CN', 'JP', 'KR', 'MN', 'ID',
      'MY', 'PH', 'TH', 'VN', 'KH', 'LA', 'MM', 'SG', 'KZ', 'UZ', 'TJ', 'KG', 'TM',
    ],
  },
  {
    code: 'me',
    name: 'Middle East',
    countries: [
      'IQ', 'SY', 'LB', 'JO', 'IR', 'IL', 'PS', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM',
      'YE', 'TR', 'EG',
    ],
  },
];

export const DEFAULT_REGION: RegionCode = 'eu';
export const DB_PREFIX = 'tigress';

const PG = {
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER ?? 'postgres',
  password: process.env.PGPASSWORD ?? 'postgres',
};

export function databaseName(target: RegionCode | 'directory'): string {
  return `${DB_PREFIX}_${target}`;
}

export function connectionString(target: RegionCode | 'directory'): string {
  const override = process.env[`DB_URL_${target.toUpperCase()}`];
  if (override) return override;
  return buildUrl(databaseName(target));
}

export function adminConnectionString(): string {
  return buildUrl('postgres');
}

function buildUrl(database: string): string {
  const user = encodeURIComponent(PG.user);
  const password = encodeURIComponent(PG.password);
  return `postgres://${user}:${password}@${PG.host}:${PG.port}/${database}`;
}

/** Secret for the e-mail lookup HMAC in the directory DB. */
export const EMAIL_LOOKUP_SECRET =
  process.env.EMAIL_LOOKUP_SECRET ?? 'dev-only-secret-change-me';

/** Session lifetimes. "Keep me signed in" on the login page selects the long one. */
export const SESSION_TTL_HOURS = { normal: 12, keepSignedIn: 24 * 30 } as const;
