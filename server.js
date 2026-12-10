import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const pages = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/sprites/fighter.png', ['sprites/fighter.png', 'image/png']],
  ['/sprites/warden.png', ['sprites/warden.png', 'image/png']],
  ['/sprites/scramble.png', ['sprites/scramble.png', 'image/png']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/machine.js', ['machine.js', 'text/javascript']],
  ['/examples.js', ['examples.js', 'text/javascript']],
]);

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  const page = pages.get(pathname);
  if (!page) {
    response.writeHead(404).end('Page not found');
    return;
  }

  try {
    const body = await readFile(new URL(page[0], import.meta.url));
    const type = page[1].startsWith('image/') ? page[1] : page[1] + '; charset=utf-8';
    response.writeHead(200, { 'Content-Type': type });
    response.end(body);
  } catch {
    response.writeHead(500).end('Could not load the game');
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Boss Fight in 16 Instructions · http://127.0.0.1:' + port);
});
