import { UPLOAD_PART_SIZE, uploadTicket } from '@project-c/contracts';
import { z } from 'zod';
import { sendJson } from '@/lib/send-json';
import type { StarterFile } from './authored-problem';

async function checked(response: Response | null) {
  if (response?.ok) return response;
  const error = z
    .object({ message: z.string() })
    .safeParse(await response?.json().catch(() => undefined));
  if (error.success && response?.status !== 500)
    throw new Error(error.data.message);
  throw new Error(
    '파일을 올리지 못했습니다. 연결을 확인하고 다시 선택해 주세요.',
  );
}

export async function uploadFile(
  file: File,
  path: string,
  scope: 'starter' | 'hidden',
  report: (value: number) => void,
): Promise<StarterFile> {
  if (!file.size) throw new Error('내용이 없는 파일은 등록할 수 없어요.');
  if (!crypto.subtle) throw new Error('보안 연결에서 파일을 등록해 주세요.');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await file.arrayBuffer(),
  );
  const sha256 = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  const reservation = await checked(
    await sendJson('POST', '/problem-uploads', {
      path,
      scope,
      size: file.size,
      sha256,
    }),
  );
  const ticket = uploadTicket.parse(await reservation.json());
  if (ticket.path !== '/api/problem-uploads/' + ticket.uploadId)
    throw new Error('파일 등록 경로를 확인할 수 없어요.');
  const parts = Math.ceil(file.size / UPLOAD_PART_SIZE);
  let complete = 0;
  for (let start = 0; start < parts; start += 3) {
    await Promise.all(
      Array.from({ length: Math.min(3, parts - start) }, async (_, offset) => {
        const index = start + offset;
        await checked(
          await fetch(ticket.path + '/parts/' + index, {
            method: 'PUT',
            headers: { 'content-type': 'application/octet-stream' },
            body: file.slice(
              index * UPLOAD_PART_SIZE,
              (index + 1) * UPLOAD_PART_SIZE,
            ),
          }).catch(() => null),
        );
        report(Math.floor((++complete / parts) * 100));
      }),
    );
  }
  const response = await checked(
    await sendJson('POST', '/problem-uploads/' + ticket.uploadId + '/complete'),
  );
  const saved = z
    .object({
      uploadId: z.literal(ticket.uploadId),
      size: z.literal(file.size),
    })
    .parse(await response.json());
  return {
    ...saved,
    path,
    description: Math.ceil(file.size / 1024).toLocaleString('ko-KR') + ' KB',
  };
}
