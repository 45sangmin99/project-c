import {
  desktopSchema,
  snapshotSchema,
  type DesktopRequest,
  type Remote,
} from '../../lib/desktop';
import { getFiles, type WorkFile, type Studio, type Problem } from './solver';

export async function desktopAccess() {
  const res = await fetch('/api/desktop', { cache: 'no-store' });
  if (!res.ok) throw new Error('Desktop unavailable');
  return desktopSchema.parse(await res.json());
}

export async function command(
  input: DesktopRequest,
  retry = 0,
): Promise<unknown> {
  const res = await fetch('/api/desktop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 409 && input.action !== 'terminal' && retry < 4) {
    await new Promise((resolve) => setTimeout(resolve, 150 * (retry + 1)));
    return command(input, retry + 1);
  }
  if (!res.ok) throw new Error('Desktop unavailable');
  return res.json();
}

async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function seed(
  owner: string,
  problem: Problem,
  studio: Studio,
): Promise<Remote> {
  const id = crypto.randomUUID();
  const files = getFiles(problem, studio).map((f) => ({
    name: f.name,
    text: f.text,
    editable: studio.files.includes(f),
  }));
  const revision = Object.fromEntries(
    await Promise.all(
      studio.files.map(async ({ name, text }) => [name, await hash(text)]),
    ),
  );
  await command({ action: 'seed', owner, problem: id, files });
  return { id, revision };
}

// A deletion in a filtered snapshot cannot safely be distinguished from an
// omitted file. Preserve the editor copy. Never silently discard either edit.
export async function mergeSnapshot(
  local: WorkFile[],
  incoming: WorkFile[],
  revision: Remote['revision'],
) {
  const files = new Map(local.map((f) => [f.name, f]));
  const conflicts: string[] = [];
  for (const entry of incoming) {
    const previous = files.get(entry.name);
    if (previous?.text === entry.text) continue;
    const before = revision[entry.name];
    if (before === (await hash(entry.text))) continue;
    if (previous && before !== (await hash(previous.text))) {
      conflicts.push(entry.name);
    } else {
      files.set(entry.name, entry);
    }
  }
  return { files: Array.from(files.values()), conflicts };
}

export async function readRemote(
  owner: string,
  remote: Remote,
  studio: Studio,
  problem: Problem,
) {
  const snapshot = snapshotSchema.parse(
    await command({ action: 'read', owner, problem: remote.id }),
  );
  const locked = new Set(
    getFiles(problem, studio)
      .filter((f) => !studio.files.includes(f))
      .map((f) => f.name),
  );
  const incoming = snapshot.files.filter((f) => !locked.has(f.name));
  const { files, conflicts } = await mergeSnapshot(
    studio.files,
    incoming,
    remote.revision,
  );
  if (conflicts.length > 0) {
    throw new Error(
      '동시에 수정한 파일이 있어요. 양쪽 내용을 일치시킨 뒤 다시 시도하세요. ' +
        conflicts.join(', '),
    );
  }
  const revision = Object.fromEntries(
    await Promise.all(
      incoming.map(async ({ name, text }) => [name, await hash(text)]),
    ),
  );
  return { studio: { ...studio, files }, remote: { ...remote, revision } };
}
