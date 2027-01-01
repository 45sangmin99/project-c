import { Injectable } from '@nestjs/common';
import { CachedLoader } from './cached-loader.js';
import { ensureFile, type RemoteFile } from './model-files.js';
import { browserModelFiles } from './models.js';

/** 응시자의 휴대폰과 컴퓨터가 돌릴 모델 파일. 외부에서 받지 않도록 이 서버가 받아 두었다가 내려준다. 이 서버는 모델을 돌리지 않는다. */
@Injectable()
export class BrowserModelsService {
  private readonly paths = new Map(
    Object.values(browserModelFiles).map((file) => [
      file.sha256,
      new CachedLoader(() => downloadFile(file)),
    ]),
  );

  /** 첫 응시자가 기다리지 않도록 서버를 켤 때 부른다. */
  async prepare(): Promise<void> {
    await Promise.all([...this.paths.values()].map((path) => path.get()));
  }

  /** 내려줄 수 있는 모델이 아니면 undefined다. */
  async findPath(sha256: string): Promise<string | undefined> {
    return await this.paths.get(sha256)?.get();
  }
}

async function downloadFile(file: RemoteFile): Promise<string> {
  await ensureFile(file);
  return file.path;
}
