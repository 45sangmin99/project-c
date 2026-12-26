import { spawn } from 'node:child_process';
import { SAMPLE_MS } from './face-spans.js';

const TIMEOUT_MS = 30_000;
/** 4K까지만 읽는다. 크기를 속인 영상이 메모리를 다 쓰지 못하게 한다. */
const MAX_PIXELS = 3840 * 2160;
const MAX_OUTPUT_BYTES = 200 * 1024 * 1024;
/** JPEG의 끝과 다음 JPEG의 시작. 압축한 내용 안에는 나오지 않는다. */
const JPEG_BOUNDARY = Buffer.from([0xff, 0xd9, 0xff, 0xd8]);
const JPEG_START = Buffer.from([0xff, 0xd8]);

const JPEG_OUTPUT = '-f image2pipe -c:v mjpeg pipe:1';

const DEMUXERS: Readonly<Record<string, string>> = {
  'video/webm': 'matroska',
  'video/mp4': 'mp4',
};

/** 영상이 깨졌거나 읽을 수 없는 형식이다. 다시 해도 결과가 같다. */
export class UnreadableVideoError extends Error {
  override readonly name = 'UnreadableVideoError';
}

export interface VideoFile {
  readonly content: Buffer;
  readonly mimeType: string;
  readonly durationMs: number;
}

/** 1초마다 한 장씩 JPEG로 뽑는다. n번째 사진은 n초와 n+1초의 가운데쯤이다. */
export async function extractFrames(
  { content, mimeType, durationMs }: VideoFile,
  signal?: AbortSignal,
): Promise<Buffer[]> {
  const demuxer = DEMUXERS[mimeType];
  if (demuxer === undefined) {
    throw new UnreadableVideoError(`읽을 수 없는 형식: ${mimeType}`);
  }
  const frameCount = Math.ceil(durationMs / SAMPLE_MS);
  // 형식(-f)을 정해 두지 않으면, 영상인 척하는 재생 목록으로 서버의 파일이나 주소를 열게 할 수 있다.
  const output = await runFfmpeg(
    `-protocol_whitelist pipe -f ${demuxer} -max_pixels ${MAX_PIXELS} -threads 1 -i pipe:0 -an -vf fps=1:start_time=0 -frames:v ${frameCount} -q:v 3 ${JPEG_OUTPUT}`,
    content,
    signal,
  );
  const frames = splitJpegs(output);
  if (frames.length === 0) {
    throw new UnreadableVideoError('영상에 화면이 없습니다');
  }
  return frames;
}

/** ffmpeg가 있고 JPEG를 만들 수 있는지 확인한다. 얼굴이 없는 작은 사진을 돌려준다. */
export function createBlankFrame(signal?: AbortSignal): Promise<Buffer> {
  return runFfmpeg(
    `-f lavfi -i color=black:s=64x64 -frames:v 1 ${JPEG_OUTPUT}`,
    Buffer.alloc(0),
    signal,
  );
}

function runFfmpeg(
  options: string,
  input: Buffer,
  signal?: AbortSignal,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-v', 'error', ...options.split(' ')], {
      signal,
      timeout: TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    const chunks: Buffer[] = [];
    let byteSize = 0;
    let message = '';
    child.stdout.on('data', (chunk: Buffer) => {
      byteSize += chunk.length;
      if (byteSize > MAX_OUTPUT_BYTES) {
        child.kill('SIGKILL');
      } else {
        chunks.push(chunk);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      message = (message + text).slice(0, 500);
    });
    // 필요한 만큼 뽑으면 다 읽기 전에 끝난다. 실패했는지는 종료 코드로 안다.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(chunks));
      } else {
        const [reason] = message.trim().split('\n');
        reject(new UnreadableVideoError(reason || `ffmpeg 종료 ${code}`));
      }
    });
  });
}

function splitJpegs(output: Buffer): Buffer[] {
  if (!output.subarray(0, JPEG_START.length).equals(JPEG_START)) {
    return [];
  }
  const frames: Buffer[] = [];
  let start = 0;
  while (start < output.length) {
    const boundary = output.indexOf(JPEG_BOUNDARY, start);
    const end =
      boundary === -1 ? output.length : boundary + JPEG_BOUNDARY.length / 2;
    frames.push(output.subarray(start, end));
    start = end;
  }
  return frames;
}
