import http from 'node:http';
import { handleApiRequest } from './app.mjs';

const port = Number(process.env.PORT || 3001);

const server = http.createServer(async (req, res) => {
  const handled = await handleApiRequest(req, res);
  if (!handled) {
    res.statusCode = 404;
    res.end('Not found');
  }
});

server.listen(port, () => {
  console.log(
    `Pharmacy Shelf API server listening on http://localhost:${port}`,
  );
});
