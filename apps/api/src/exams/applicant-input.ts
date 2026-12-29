import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';

const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^=+@-]/)
  .refine((v) => !/[\p{Cc}]/u.test(v));
const row = z.strictObject({
  name: label,
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  position: label,
  applicationText: z.string().trim().max(12000).optional(),
  screeningScore: z.int().min(0).max(100),
});
type ApplicantRow = z.infer<typeof row>;
const header = ['이름', '이메일', '지원 직무', '서류 평가 점수'];
function csv(buffer: Buffer): unknown[] {
  try {
    const records: string[][] = parse(
      new TextDecoder('utf-8', { fatal: true }).decode(buffer),
      {
        bom: true,
        skip_empty_lines: true,
        trim: true,
        max_record_size: 16000,
        to: 5002,
      },
    );
    const titles = records.shift();
    if (
      !titles ||
      ![header, [...header, '지원서']].some(
        (fields) => JSON.stringify(titles) === JSON.stringify(fields),
      )
    )
      throw new Error();
    return records.map(([name, email, position, score, applicationText]) => ({
      applicationText,
      name,
      email,
      position,
      screeningScore: /^\d{1,3}$/.test(score) ? Number(score) : null,
    }));
  } catch {
    throw new BadRequestException('UTF-8 CSV의 열 이름과 구분자를 확인하세요.');
  }
}

export function readRows(type: string | undefined, body: unknown) {
  const media = type?.split(';')[0].trim().toLowerCase();
  if (media !== 'text/csv' && media !== 'application/json')
    throw new UnsupportedMediaTypeException();
  const raw =
    media === 'text/csv' && Buffer.isBuffer(body)
      ? csv(body)
      : media === 'application/json'
        ? body
        : null;
  if (!Array.isArray(raw) || !raw.length || raw.length > 5000)
    throw new BadRequestException('1~5,000건을 입력하세요.');
  const rows: ApplicantRow[] = [];
  const errors: { row: number; field: string }[] = [];
  const sourceRows = new Map<string, number>();
  raw.forEach((value, i) => {
    const parsed = row.safeParse(value);
    if (!parsed.success) {
      errors.push({
        row: i + 1,
        field: String(parsed.error.issues[0].path[0] ?? 'record'),
      });
    } else if (sourceRows.has(parsed.data.email)) {
      errors.push({ row: i + 1, field: 'duplicate' });
    } else {
      sourceRows.set(parsed.data.email, i + 1);
      rows.push(parsed.data);
    }
  });
  return { rows, sourceRows, errors, total: raw.length };
}
