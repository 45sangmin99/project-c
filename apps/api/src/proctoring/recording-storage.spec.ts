import { randomUUID } from 'node:crypto';
import {
  DeleteObjectsCommand,
  ListObjectVersionsCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterEach, expect, test, vi } from 'vitest';
import { RecordingStorage } from './recording-storage.js';

const prefix = 'proctoring/' + randomUUID() + '/';
const photo = prefix + 'photos/' + randomUUID();
const video = prefix + 'segments/' + randomUUID();
function setup() {
  vi.stubEnv('S3_BUCKET', 'dev-test');
  // 이 검사는 콜백 형식 대신 Promise 형식의 두 요청만 사용한다.
  type StorageClient = {
    send(
      command: ListObjectVersionsCommand | DeleteObjectsCommand,
    ): Promise<unknown>;
  };
  const send = vi
    .spyOn(S3Client.prototype as StorageClient, 'send')
    .mockRejectedValue(new Error('unexpected'));
  return { send, storage: new RecordingStorage() };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('세션의 사진·영상·이전 버전과 삭제 표시를 다음 페이지까지 정리한다', async () => {
  const { storage, send } = setup();
  const versions = [
    { Key: photo, VersionId: 'null' },
    { Key: photo, VersionId: 'b' },
  ];
  const mark = { Key: photo, VersionId: 'm' };
  const segment = { Key: video, VersionId: 'c' };
  send
    .mockResolvedValueOnce({
      Versions: versions,
      DeleteMarkers: [mark],
      IsTruncated: true,
      NextKeyMarker: photo,
      NextVersionIdMarker: 'm',
    })
    .mockResolvedValueOnce({ Versions: [segment] })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({});
  await storage.deleteFolder(prefix);
  const commands = send.mock.calls.map(([cmd]) => cmd);
  expect(commands[0]).toBeInstanceOf(ListObjectVersionsCommand);
  expect(commands[2]).toBeInstanceOf(DeleteObjectsCommand);
  expect(commands.map((c) => c.input)).toMatchObject([
    { Bucket: 'dev-test', Prefix: prefix },
    { Prefix: prefix, KeyMarker: photo, VersionIdMarker: 'm' },
    { Delete: { Objects: [...versions, mark] } },
    { Delete: { Objects: [segment] } },
  ]);
});
test('늦게 올라온 조각의 모든 버전만 삭제하고 다른 사진과 영상은 남긴다', async () => {
  const { storage, send } = setup();
  const versions = [
    { Key: video, VersionId: 'a' },
    { Key: video, VersionId: 'b' },
  ];
  send
    .mockResolvedValueOnce({
      Versions: [
        ...versions,
        { Key: photo, VersionId: 'x' },
        { Key: video + '2', VersionId: 'c' },
      ],
    })
    .mockResolvedValueOnce({});
  await storage.deleteFiles([video, video]);
  expect(send.mock.calls[1][0].input).toMatchObject({
    Delete: { Objects: versions },
  });
});
test('응시 자료나 전체 감독 폴더는 삭제 대상으로 받지 않는다', async () => {
  const { storage, send } = setup();
  await expect(storage.deleteFolder('proctoring/')).rejects.toThrow();
  await expect(
    storage.deleteFiles([video, 'workspaces/id/submissions/x']),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
test.each([
  { Versions: [{ Key: video }] },
  { Versions: [{ Key: 'proctoring/other/photos/1', VersionId: 'x' }] },
  { IsTruncated: true },
])(
  '불완전하거나 다른 세션인 응답은 폐기 완료로 기록하지 않는다',
  async (page) => {
    const { storage, send } = setup();
    send.mockResolvedValueOnce(page);
    await expect(storage.deleteFolder(prefix)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  },
);
test('S3 부분 삭제 실패는 재처리할 수 있게 전달한다', async () => {
  const { storage, send } = setup();
  send
    .mockResolvedValueOnce({ Versions: [{ Key: photo, VersionId: 'x' }] })
    .mockResolvedValueOnce({ Errors: [{ Code: 'AccessDenied' }] });
  await expect(storage.deleteFolder(prefix)).rejects.toThrow('삭제');
});
