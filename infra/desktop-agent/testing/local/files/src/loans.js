import { readFileSync } from 'node:fs';

const source = new URL('../data/loans.csv', import.meta.url);

export function readLoans() {
  const [header, ...rows] = readFileSync(source, 'utf8').trim().split('\n');
  const names = header.split(',');
  return rows.map((row) => {
    const values = row.split(',');
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  });
}
