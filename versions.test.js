import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// A browser must never pair a new page with an old saved script.
test('every script and style link carries the same version', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  // sw.js carries no version, because browsers check it for changes themselves.
  const links = (read('index.html') + read('app.js').replace("'sw.js'", '') + read('parse-event.js')).match(/[\w-]+\.(js|css)(\?v=\d+)?(?=['"])/g);
  assert.equal(links.length, 11);
  assert.equal(new Set(links.map((l) => l.split('?v=')[1])).size, 1);
  assert.ok(links.every((l) => l.includes('?v=')));
});

test('the saved copy uses the same version and holds every linked file', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const sw = read('sw.js');
  const version = sw.match(/VERSION = (\d+);/)[1];
  const links = (read('index.html') + read('app.js') + read('parse-event.js')).match(/[\w-]+\.(js|css)\?v=\d+/g);
  for (const link of links) {
    const [file, v] = link.split('?v=');
    assert.equal(v, version);
    assert.ok(sw.includes(`'${file}'`), file);
  }
});
