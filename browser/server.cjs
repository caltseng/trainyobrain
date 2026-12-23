const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Serves a build under a subpath, as main-branch.com does, so any root-relative URL fails the checks.
const prefix = '/trainyobrain/';
const types = {
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function createServer(root) {
  root = path.resolve(root);
  return http.createServer((request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400);
      response.end();
      return;
    }
    if (!pathname.startsWith(prefix)) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    let file = path.resolve(root, '.' + pathname.slice(prefix.length - 1));
    if (file !== root && !file.startsWith(root + path.sep)) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (error, data) => {
      response.writeHead(error ? 404 : 200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      });
      response.end(error ? 'Not found' : data);
    });
  });
}

module.exports = createServer;
