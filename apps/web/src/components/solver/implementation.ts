import type { PracticeManifest } from '../../lib/practice-catalog';
import type { WorkFile } from './solver';

const JVM_BUILDS = ['pom.xml', 'build.gradle', 'build.gradle.kts'];
const TOOLCHAINS = [
  {
    language: 'Python',
    source: /\.py$/i,
    build: ['requirements.txt', 'pyproject.toml', 'Pipfile', 'setup.py'],
  },
  { language: 'JavaScript', source: /\.[cm]?js$/i, build: ['package.json'] },
  { language: 'Java', source: /\.java$/i, build: JVM_BUILDS },
  { language: 'Kotlin', source: /\.kt$/i, build: JVM_BUILDS },
  {
    language: 'Scala',
    source: /\.scala$/i,
    build: [...JVM_BUILDS, 'build.sbt'],
  },
];

type Implementation = NonNullable<PracticeManifest['implementation']>;

/** 빈 파일, 테스트와 빌드 스크립트로는 구현 언어를 정하지 않는다. */
export function inspectImplementation(
  rule: Implementation,
  files: readonly WorkFile[],
): { languages: string[]; missing: string[] } {
  const written = files.filter((file) => file.text.trim());
  const sources = written.filter(
    ({ name }) =>
      name.startsWith(rule.directory ?? '') &&
      !/(^|\/)(tests?|__tests__|node_modules|build|dist|target|\.venv|docs|prompts)\//i.test(
        name,
      ) &&
      !/(^|\/)(setup\.py|test_[^/]+\.py|[^/]+[._](test|spec)\.[^/]+)$/i.test(
        name,
      ),
  );
  const matches = TOOLCHAINS.filter(
    ({ language, source }) =>
      rule.allowed.includes(language) &&
      sources.some(({ name }) => source.test(name)),
  );
  const missing: string[] = [];
  if (!matches.length) {
    missing.push('소스 코드');
  }
  if (rule.requiresBuild) {
    const candidates = matches.length
      ? matches
      : TOOLCHAINS.filter(({ language }) => rule.allowed.includes(language));
    if (
      !candidates.some(({ build }) =>
        written.some(({ name }) => build.includes(name)),
      )
    ) {
      missing.push('빌드 설정');
    }
  }
  return { languages: matches.map(({ language }) => language), missing };
}
