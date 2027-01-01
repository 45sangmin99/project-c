import {
  practiceMaterials,
  type PracticeMaterial,
  workspaceManifest,
} from '@project-c/contracts';
import { hash } from '../workspaces/workspace-policy.js';
export function materialBytes({ brief }: PracticeMaterial) {
  return Buffer.from(
    [
      '# ' + brief.title,
      brief.request,
      ...brief.sections.map(
        (section) =>
          '## ' +
          section.title +
          '\n\n' +
          (section.intro ? section.intro + '\n\n' : '') +
          section.items
            .map(
              (item, i) =>
                (section.collectAnswers ? i + 1 + '. ' : '- ') + item,
            )
            .join('\n'),
      ),
    ].join('\n\n') + '\n',
  );
}

export function imageMaterial(material: PracticeMaterial) {
  const bytes = materialBytes(material);
  const sha256 = hash(bytes);
  const key = 'bundle:' + material.id + '/v' + material.number + '/' + sha256;
  const manifest = workspaceManifest.parse({
    files: [{ path: 'PROBLEM.md', size: bytes.length, sha256 }],
  });
  return { bytes, sha256, key, manifest };
}
export function resolveMaterial(id: string, key: string) {
  return practiceMaterials
    .filter((m) => m.id === id)
    .map(imageMaterial)
    .find((m) => m.key === key);
}
