// Approved schema installation through the private setup-db tunnel.
// The local address is just the TCP peer. Verify the remote RDS name.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { grantAssessmentAccess } from '../../../packages/database/dist/assessment-access.js';

const { PGHOST, PGSSLMODE, PGSSLROOTCERT, PGPASSWORD } = process.env;
if (
  !/^sphinx-judge-dev\.[a-z0-9]+\.ap-northeast-2\.rds\.amazonaws\.com$/.test(PGHOST ?? '') ||
  PGSSLMODE !== 'verify-full' || !PGSSLROOTCERT || !PGPASSWORD
) {
  throw new Error('Use the shared Sphinx RDS hostname, CA bundle and migration password.');
}
const db = drizzle({
  connection: {
    host: '127.0.0.1',
    port: 15432,
    user: 'sphinx_prod_migrate',
    database: 'sphinx_prod',
    password: PGPASSWORD,
    max: 1,
    connectionTimeoutMillis: 10000,
    ssl: {
      rejectUnauthorized: true,
      servername: PGHOST,
      ca: readFileSync(PGSSLROOTCERT, 'utf8'),
    },
  },
});
delete process.env.PGPASSWORD;
try {
  const identity = await db.$client.query(
    "SELECT current_database()='sphinx_prod' AND current_user='sphinx_prod_migrate' AND ssl AND NOT has_database_privilege(current_user,'sphinx','CONNECT') AS allowed FROM pg_stat_ssl WHERE pid=pg_backend_pid()",
  );
  if (!identity.rows[0]?.allowed) throw new Error('Unexpected target.');
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../../packages/database/migrations', import.meta.url)),
  });
  await grantAssessmentAccess(db, 'sphinx_prod_api');
  console.log('Production schema and assessment access installed.');
} catch {
  console.error('Production schema installation failed. Check the tunnel, TLS and migration role.');
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
