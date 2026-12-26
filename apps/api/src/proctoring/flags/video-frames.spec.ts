import { execFileSync, spawnSync } from 'node:child_process';
import { beforeAll, describe, expect, test } from 'vitest';
import sharp from 'sharp';
import {
  createBlankFrame,
  extractFrames,
  UnreadableVideoError,
} from './video-frames.js';

/** ffmpeg가 없는 컴퓨터에서도 나머지 테스트는 돌게 한다. */
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

/** 처음 3초는 빨강, 나머지는 파랑인 영상 */
function createVideo(seconds: number): Buffer {
  const red = '-f lavfi -i color=red:s=64x36:r=15:d=3';
  const blue = `-f lavfi -i color=blue:s=64x36:r=15:d=${seconds - 3}`;
  const options = `-v error ${red} ${blue} -filter_complex [0][1]concat=n=2 -c:v libvpx -f webm pipe:1`;
  return execFileSync('ffmpeg', options.split(' '));
}

async function findColor(jpeg: Buffer): Promise<string> {
  const { channels } = await sharp(jpeg).stats();
  return channels[0].mean > channels[2].mean ? '빨강' : '파랑';
}

describe.skipIf(!hasFfmpeg)('ffmpeg', () => {
  let video: Buffer;
  beforeAll(() => {
    video = createVideo(6);
  });

  test('1초마다 한 장씩 순서대로 뽑는다', async () => {
    const frames = await extractFrames({
      content: video,
      mimeType: 'video/webm',
      durationMs: 6000,
    });
    expect(await Promise.all(frames.map(findColor))).toEqual([
      '빨강',
      '빨강',
      '빨강',
      '파랑',
      '파랑',
      '파랑',
    ]);
  });

  test('알린 길이보다 긴 영상은 알린 만큼만 뽑는다', async () => {
    const frames = await extractFrames({
      content: video,
      mimeType: 'video/webm',
      durationMs: 2500,
    });
    expect(frames).toHaveLength(3);
  });

  test.each([
    ['깨진 영상', 'video/webm', '영상 대신 쓰는 내용'],
    [
      '재생 목록',
      'video/webm',
      '#EXTM3U\n#EXTINF:10,\nfile:///etc/hosts\n#EXT-X-ENDLIST\n',
    ],
    ['모르는 형식', 'text/plain', '글'],
  ])('%s은 읽지 않는다', async (_, mimeType, text) => {
    await expect(
      extractFrames({
        content: Buffer.from(text),
        mimeType,
        durationMs: 10_000,
      }),
    ).rejects.toThrow(UnreadableVideoError);
  });

  test('도구를 확인할 때 쓸 사진을 만든다', async () => {
    const { format } = await sharp(await createBlankFrame()).metadata();
    expect(format).toBe('jpeg');
  });
});
