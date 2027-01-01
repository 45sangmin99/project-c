import { glob } from 'node:fs/promises';
import typedCssModules from 'typed-css-modules';

// tcm CLI는 생성 오류를 출력하고도 성공할 수 있어 빌드에 오류를 직접 전달한다.
const creator = new typedCssModules.default();
for await (const file of glob('src/**/*.module.css')) {
  const declaration = await creator.create(file);
  await declaration.writeFile();
}
