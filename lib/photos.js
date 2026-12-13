'use strict';

const multer = require('multer');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');

// Keep images outside the static website. Only the authorized route serves them.
const folder = path.join(__dirname, '..', 'uploads', 'projects');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5 * 1024 * 1024, fields: 2000, fieldSize: 20000 }
}).array('photos', 5);

function receive(req, res, next) {
  upload(req, res, error => {
    if (error) return res.status(400).send('Upload up to five photos, each no larger than 5 MB.');
    next();
  });
}

async function save(files, names) {
  if (!files?.length) return;
  await fs.mkdir(folder, { recursive: true });
  for (const file of files) {
    // Decode and re-encode raster images, stripping filenames and metadata.
    let bytes;
    try {
      const image = sharp(file.buffer, { limitInputPixels: 40000000 });
      if (!['jpeg', 'png', 'webp'].includes((await image.metadata()).format)) throw new Error();
      bytes = await image.rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 88 }).toBuffer();
    } catch {
      throw Object.assign(new Error('Choose a valid JPEG, PNG or WebP photo up to 40 megapixels.'), { status: 400 });
    }
    const name = randomUUID() + '.jpg';
    await fs.writeFile(path.join(folder, name), bytes, { flag: 'wx' });
    names.push(name);
  }
}

async function discard(names) {
  await Promise.all(names.map(name => fs.rm(path.join(folder, name), { force: true })
    .catch(error => console.error('Photo cleanup failed', error.code))));
}

function install(app, pool, auth) {
  app.get('/api/project-requests/:requestId/photos/:slot', auth.recordAccess('request'), async (req, res) => {
    const { requestId, slot } = req.params;
    if (!/^[1-5]$/.test(slot)) return res.sendStatus(404);
    const [rows] = await pool.execute(
      'SELECT file_path FROM project_photos WHERE request_id = ? AND photo_slot = ?', [requestId, slot]);
    const name = rows[0]?.file_path;
    if (!name || !/^[a-f0-9-]{36}\.jpg$/.test(name)) return res.sendStatus(404);
    res.sendFile(name, { root: folder, cacheControl: false }, error => {
      if (error && !res.headersSent) res.sendStatus(404);
    });
  });
}

module.exports = { receive, save, discard, install };
