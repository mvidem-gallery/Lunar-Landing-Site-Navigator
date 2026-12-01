import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ephemeris, terrainDetail, imageryTile } from './core.mjs';
import { ensureDriveFile, hasDriveFile, preferLocalAssets } from '../assets/driveClient.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../../..');
const DATA_DIR = path.join(PROJECT_ROOT, 'services', 'lunar-horizon', 'data');
const ASSETS_DIR = path.join(PROJECT_ROOT, 'services', 'lunar-horizon', 'assets');

const MIME_TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.packed': 'application/octet-stream',
  '.webp': 'image/webp',
};

const STATIC_DATA_FILES = ['terrain.json', 'far.json', 'global-dem.bin'];
const STATIC_ASSET_FILES = ['three.js', 'earth-blue-marble.webp', 'stars-hyg.bin'];

async function resolveLunarHorizonFile(logicalRelDir, fileName, localBaseDir) {
  const localPath = path.join(localBaseDir, fileName);
  const logicalPath = `${logicalRelDir}/${fileName}`;

  if (preferLocalAssets() && fs.existsSync(localPath)) {
    return localPath;
  }
  if (hasDriveFile(logicalPath)) {
    const resolved = await ensureDriveFile(logicalPath);
    if (resolved?.path && fs.existsSync(resolved.path)) {
      return resolved.path;
    }
  }
  if (fs.existsSync(localPath)) {
    return localPath;
  }
  return null;
}

async function packPolarDem(name) {
  const metaPath = path.join(DATA_DIR, `${name}.json`);
  const binPath = await resolveLunarHorizonFile(
    'services/lunar-horizon/data',
    `${name}.bin`,
    DATA_DIR
  );
  if (!fs.existsSync(metaPath) || !binPath) {
    throw new Error(`Missing polar DEM assets for ${name} (check Google Drive manifest or local files)`);
  }

  const { width, height } = JSON.parse(await fsp.readFile(metaPath, 'utf8'));
  const source = await fsp.readFile(binPath);
  const floats = new Float32Array(source.buffer, source.byteOffset, width * height);
  const packed = Buffer.allocUnsafe(width * height * 2);

  for (let row = 0; row < height; row++) {
    let previous = 0;
    const rowStart = row * width;
    const rowEnd = rowStart + width;
    for (let i = rowStart; i < rowEnd; i++) {
      const meters = floats[i];
      const value = Number.isFinite(meters) ? Math.round(meters * 2) : -32768;
      packed.writeUInt16LE((value - previous) & 0xffff, i * 2);
      previous = value;
    }
  }

  return gzipSync(packed);
}

async function handleApiRoute(pathname, fullUrl, res) {
  try {
    if (pathname === '/api/ephemeris') {
      const data = await ephemeris(fullUrl);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      });
      res.end(JSON.stringify(data));
      return true;
    }

    if (pathname === '/api/terrain-detail' || pathname === '/api/imagery') {
      const result =
        pathname === '/api/imagery'
          ? await imageryTile(fullUrl)
          : await terrainDetail(fullUrl, { preferCompactRanges: true });

      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.status === 204 || result.status === 304) {
        res.end();
      } else {
        res.end(Buffer.from(await result.arrayBuffer()));
      }
      return true;
    }
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err?.message || 'Service temporarily unavailable.' }));
    return true;
  }

  return false;
}

export function createLunarHorizonMiddleware({ warmup = false } = {}) {
  const packedCache = new Map();
  const packedInFlight = new Map();

  const getPackedAsset = async (name) => {
    if (packedCache.has(name)) return packedCache.get(name);
    if (packedInFlight.has(name)) return packedInFlight.get(name);
    const work = packPolarDem(name).then((buf) => {
      packedCache.set(name, buf);
      packedInFlight.delete(name);
      return buf;
    }, (err) => {
      packedInFlight.delete(name);
      throw err;
    });
    packedInFlight.set(name, work);
    return work;
  };

  if (warmup) {
    setTimeout(() => {
      Promise.all([getPackedAsset('terrain'), getPackedAsset('far')]).catch(() => {
        // Ignore if polar DEM files are not yet available
      });
    }, 150).unref?.();
  }

  const middleware = async function lunarHorizonMiddleware(req, res, next) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;

      if (await handleApiRoute(pathname, url, res)) {
        return;
      }

      if (pathname === '/terrain.packed' || pathname === '/far.packed') {
        const name = pathname.slice(1, pathname.indexOf('.'));
        const payload = await getPackedAsset(name);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': payload.byteLength,
          'Cache-Control': 'public, max-age=604800',
        });
        res.end(payload);
        return;
      }

      let filePath = null;
      const rel = pathname.replace(/^\/+/, '');
      if (rel && !rel.includes('..')) {
        if (STATIC_ASSET_FILES.includes(rel)) {
          filePath = await resolveLunarHorizonFile(
            'services/lunar-horizon/assets',
            rel,
            ASSETS_DIR
          );
        } else if (STATIC_DATA_FILES.includes(rel)) {
          filePath = await resolveLunarHorizonFile(
            'services/lunar-horizon/data',
            rel,
            DATA_DIR
          );
        }
      }

      if (!filePath || !fs.existsSync(filePath)) {
        if (next) {
          next();
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: `Unknown Lunar Horizon endpoint: ${pathname}` }));
        }
        return;
      }

      const ext = path.extname(filePath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=604800',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err?.message || 'Internal Lunar Horizon error.' }));
    }
  };

  middleware.getPackedAsset = getPackedAsset;
  return middleware;
}

export function lunarHorizonPlugin() {
  const middleware = createLunarHorizonMiddleware({ warmup: true });

  return {
    name: 'lunar-horizon-integration',

    configureServer(server) {
      server.middlewares.use('/lunar-horizon', middleware);
    },

    configurePreviewServer(server) {
      server.middlewares.use('/lunar-horizon', async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        if (await handleApiRoute(url.pathname, url, res)) {
          return;
        }
        next();
      });
    },

    async writeBundle(outputOptions) {
      const outDir = outputOptions.dir || path.join(PROJECT_ROOT, 'dist');
      const targetDir = path.join(outDir, 'lunar-horizon');
      fs.mkdirSync(targetDir, { recursive: true });

      for (const file of STATIC_ASSET_FILES) {
        const srcPath = await resolveLunarHorizonFile(
          'services/lunar-horizon/assets',
          file,
          ASSETS_DIR
        );
        if (srcPath) {
          fs.copyFileSync(srcPath, path.join(targetDir, file));
        }
      }

      for (const file of STATIC_DATA_FILES) {
        const srcPath = await resolveLunarHorizonFile(
          'services/lunar-horizon/data',
          file,
          DATA_DIR
        );
        if (srcPath) {
          fs.copyFileSync(srcPath, path.join(targetDir, file));
        }
      }

      for (const name of ['terrain', 'far']) {
        try {
          const packed = await middleware.getPackedAsset(name);
          fs.writeFileSync(path.join(targetDir, `${name}.packed`), packed);
        } catch (err) {
          console.warn(`[lunar-horizon] Skipping ${name}.packed in bundle: ${err.message}`);
        }
      }
    },
  };
}
