/**
 * Queries against the app_user table of ONE regional database.
 * Every function takes the regional pool/client to use, so the caller decides the region.
 */
import type { RegionCode } from '../config.js';
import type { Queryable } from '../db/pools.js';
import type { PublicUser, RoleName } from '../types.js';

interface UserRow {
  user_id: string;
  role: RoleName;
  name: string;
  surname: string;
  email: string;
  country: string;
  home_region: RegionCode;
  birth_date: string | null;
  gender: string | null;
  preferred_language: string;
  timezone: string;
  phone_number: string | null;
  created_at: Date;
  last_login_at: Date | null;
  password_hash: string;
}

export type UserWithSecret = PublicUser & { passwordHash: string };

const SELECT_USER = `
  SELECT u.user_id, r.name AS role, u.name, u.surname, u.email, u.country, u.home_region,
         to_char(u.birth_date, 'YYYY-MM-DD') AS birth_date, u.gender, u.preferred_language,
         u.timezone, u.phone_number, u.created_at, u.last_login_at, u.password_hash
  FROM app_user u
  JOIN role r ON r.role_id = u.role_id`;

function toUser(row: UserRow): UserWithSecret {
  return {
    userId: row.user_id,
    role: row.role,
    name: row.name,
    surname: row.surname,
    email: row.email,
    country: row.country.trim(),
    homeRegion: row.home_region,
    birthDate: row.birth_date,
    gender: row.gender,
    preferredLanguage: row.preferred_language,
    timezone: row.timezone,
    phoneNumber: row.phone_number,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    passwordHash: row.password_hash,
  };
}

export function toPublicUser({ passwordHash: _omit, ...user }: UserWithSecret): PublicUser {
  return user;
}

export interface NewUserRow {
  userId: string;
  role: RoleName;
  name: string;
  surname: string;
  email: string; // already normalised
  passwordHash: string;
  country: string;
  homeRegion: RegionCode;
  birthDate?: string;
  gender?: string;
  preferredLanguage?: string;
  timezone?: string;
  phoneNumber?: string;
}

export async function insertUser(db: Queryable, u: NewUserRow): Promise<void> {
  await db.query(
    `INSERT INTO app_user (user_id, role_id, name, surname, birth_date, gender, country,
                           preferred_language, timezone, phone_number, email, password_hash, home_region)
     VALUES ($1, (SELECT role_id FROM role WHERE name = $2), $3, $4, $5, $6, $7,
             COALESCE($8, 'en'), COALESCE($9, 'UTC'), $10, $11, $12, $13)`,
    [
      u.userId, u.role, u.name, u.surname, u.birthDate ?? null, u.gender ?? null,
      u.country, u.preferredLanguage ?? null, u.timezone ?? null, u.phoneNumber ?? null,
      u.email, u.passwordHash, u.homeRegion,
    ],
  );
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserWithSecret | null> {
  const res = await db.query<UserRow>(`${SELECT_USER} WHERE u.email = $1`, [email]);
  return res.rows[0] ? toUser(res.rows[0]) : null;
}

export async function findUserById(db: Queryable, userId: string): Promise<PublicUser | null> {
  const res = await db.query<UserRow>(`${SELECT_USER} WHERE u.user_id = $1`, [userId]);
  return res.rows[0] ? toPublicUser(toUser(res.rows[0])) : null;
}

export async function touchLastLogin(db: Queryable, userId: string): Promise<Date> {
  const res = await db.query<{ last_login_at: Date }>(
    `UPDATE app_user SET last_login_at = now() WHERE user_id = $1 RETURNING last_login_at`,
    [userId],
  );
  return res.rows[0].last_login_at;
}
