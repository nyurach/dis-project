import { login, regionPool, type PublicUser, type RegionCode, type RoleName } from '../src/index.js';

export const PASSWORD = 'Password123!';

/** Logs in a seeded user found by id (or by the first row matching `where`) in a region. */
export async function loginSeeded(region: RegionCode, where: string, params: unknown[], role: RoleName): Promise<PublicUser> {
  const res = await regionPool(region).query(
    `SELECT u.email FROM app_user u JOIN role r ON r.role_id = u.role_id WHERE r.name = $1 AND ${where} ORDER BY u.email LIMIT 1`,
    [role, ...params],
  );
  if (!res.rows[0]) throw new Error(`No seeded ${role} found in ${region}. Did you run "npm run db:seed"?`);
  return (await login({ email: res.rows[0].email, password: PASSWORD, role })).user;
}

/** Prints a numbered step heading. */
export function step(n: number, text: string): void {
  console.log(`\n=== ${n}. ${text}`);
}
