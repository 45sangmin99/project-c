import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getAccounts, RESOURCES } from './scenario';
import type { Scenario } from './scenario';
export async function loadScenario(): Promise<Scenario> {
  const resources = await Promise.all(
    RESOURCES.map(async (resource) => ({
      ...resource,
      content: await readFile(
        path.join(process.cwd(), 'public/game-ops', resource.file),
        'utf8',
      ),
    })),
  );
  const template = await readFile(
    path.join(process.cwd(), 'src/app/problems/1024/investigation.html'),
    'utf8',
  );
  return { resources, accounts: getAccounts(resources), template };
}
