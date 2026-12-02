import { randomBytes } from 'node:crypto';
import { closeAllPools, getUserBySessionToken, login, logout, regionForCountry, registerUser } from '../src/index.js';

async function main() {
  const suffix = randomBytes(3).toString('hex');
  const email = `zahra.demo.${suffix}@example.com`;

  console.log(`Afghanistan (AF) routes to region: ${regionForCountry('AF')}`);
  const user = await registerUser({
    email, password: 'SafePassword1', role: 'student', name: 'Zahra', surname: 'Demo',
    country: 'AF', preferredLanguage: 'fa', timezone: 'Asia/Kabul', birthDate: '2009-04-12',
  });
  console.log(`Registered ${user.email} -> stored in the "${user.homeRegion}" database, id ${user.userId}`);

  const session = await login({ email, password: 'SafePassword1', role: 'student', keepSignedIn: true });
  console.log(`Logged in as ${session.user.name} (${session.user.role}), session expires ${session.expiresAt.toISOString()}`);
  console.log(`Session token: ${session.sessionToken.slice(0, 16)}...`);

  const me = await getUserBySessionToken(session.sessionToken);
  console.log(`Token resolves to: ${me?.name} ${me?.surname}, ${me?.country}, ${me?.timezone}`);

  await logout(session.sessionToken);
  console.log(`After logout token valid: ${(await getUserBySessionToken(session.sessionToken)) !== null}`);

  try {
    await login({ email, password: 'wrong-password' });
  } catch (err) {
    console.log(`Wrong password -> ${(err as Error).name}: ${(err as Error).message}`);
  }
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => closeAllPools());
