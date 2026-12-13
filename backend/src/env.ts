/**
 * Loads environment variables before anything else is imported.
 *
 * The database settings (PGUSER, EMAIL_LOOKUP_SECRET, ...) live in
 * tigress-db/.env, so the backend reads that file too. A backend/.env (optional)
 * is read first, so its values win; it can hold e.g. PORT.
 *
 * Must be the FIRST import of server.ts.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../.env'), quiet: true });
dotenv.config({ path: path.resolve(here, '../../tigress-db/.env'), quiet: true });
