// -----------------------------------------------------------------------------
// The fake Linksys of the tests (test/helpers/fakeLinksys.js), served over
// HTTP on POST /JNAP/, to try the Docker image of the integration without a
// router. Development only: not part of the image.
//
//   node scripts/fake-router.mjs [port] [fixture]     (8080, ea7500 by default)
//   FAKE_PASSWORD sets the admin password (secret-Linksys-pw by default).
// -----------------------------------------------------------------------------

import http from 'node:http';
import { FakeLinksys } from '../test/helpers/fakeLinksys.js';

const port = Number(process.argv[2] ?? 8080);
const router = new FakeLinksys({
  fixture: process.argv[3] ?? 'ea7500',
  password: process.env.FAKE_PASSWORD ?? 'secret-Linksys-pw',
});

http
  .createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      let json;
      try {
        json = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
      } catch {
        json = undefined;
      }
      const headers = {
        'X-JNAP-Action': request.headers['x-jnap-action'],
        'X-JNAP-Authorization': request.headers['x-jnap-authorization'],
      };
      const answer = router.handle(`http://localhost${request.url}`, {
        method: request.method,
        headers,
        json,
      });
      console.log(
        `${request.method} ${request.url} ${headers['X-JNAP-Action'] ?? '-'} → ${answer.status}`,
      );
      response.writeHead(answer.status, answer.headers);
      response.end(answer.body);
    });
  })
  .listen(port, () => console.log(`Fake Linksys on port ${port}`));
