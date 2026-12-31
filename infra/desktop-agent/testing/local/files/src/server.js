import { createServer } from 'node:http';
import { readLoans } from './loans.js';
import { createMessage, findOverdue } from './overdue.js';

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname !== '/overdue') {
    response.writeHead(404).end();
    return;
  }
  const today = url.searchParams.get('today') ?? new Date().toISOString().slice(0, 10);
  const messages = findOverdue(readLoans(), today).map(createMessage);
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(JSON.stringify({ today, messages }));
});

server.listen(5173, () => console.log('http://localhost:5173/overdue'));
