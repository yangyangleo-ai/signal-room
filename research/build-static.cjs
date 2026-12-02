'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { renderReadingRoom } = require('./reading-room.cjs');
const { archiveEdition, buildIndex } = require('./archive-edition.cjs');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ARCHIVE_DIST = path.join(DIST, 'archive');

function main() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  fs.mkdirSync(ARCHIVE_DIST, { recursive: true });
  const html = renderReadingRoom(data, { archiveBase: './archive/' });
  fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '', 'utf8');
  archiveEdition(data, { dir: ARCHIVE_DIST, refresh: true });
  buildIndex(ARCHIVE_DIST);
  console.log(JSON.stringify({ ok: true, dist: DIST, editionDate: data.editionDate }));
}

main();
