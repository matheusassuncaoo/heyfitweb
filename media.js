import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const types = { png:'image/png', jpg:'image/jpeg', webp:'image/webp', gif:'image/gif' };
const fileName = /^([a-f0-9]{40})\.(png|jpg|webp|gif)$/;

export function initMedia(db, mediaDir) {
  mkdirSync(mediaDir, { recursive:true });
  db.exec(`CREATE TABLE IF NOT EXISTS media_uploads (
    id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, mime TEXT NOT NULL,
    license TEXT NOT NULL, attribution TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}

export function readMedia(mediaDir, path) {
  const match = /^\/media\/([a-f0-9]{40}\.(?:png|jpg|webp|gif))$/.exec(path);
  if (!match || !fileName.test(match[1])) return null;
  const extension = match[1].split('.').at(-1);
  try { return { bytes:readFileSync(join(mediaDir, match[1])), type:types[extension] }; }
  catch { return null; }
}

function detect(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'png';
  if (bytes.length >= 3 && bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))) return 'jpg';
  if (bytes.length >= 12 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') return 'webp';
  if (bytes.length >= 6 && ['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6))) return 'gif';
  return null;
}

export async function uploadMedia({ req, res, db, body, json, mediaDir }) {
  const input = await body(req, 8_000_000);
  if (!['own','cc0','cc-by'].includes(input.license)) throw fail('Informe licença ou titularidade da mídia');
  if (typeof input.base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64)) throw fail('Imagem inválida');
  const bytes = Buffer.from(input.base64, 'base64');
  if (!bytes.length || bytes.length > 5_000_000) throw fail('Imagem deve ter até 5 MB');
  const ext = detect(bytes);
  if (!ext || input.mime !== types[ext]) throw fail('Formato inválido; use PNG, JPEG, WebP ou GIF');
  const attribution = String(input.attribution ?? '').trim().slice(0,250);
  if (input.license === 'cc-by' && !attribution) throw fail('Informe a atribuição da imagem CC BY');
  const name = `${randomBytes(20).toString('hex')}.${ext}`;
  const path = `/media/${name}`;
  writeFileSync(join(mediaDir,name), bytes, { flag:'wx' });
  db.prepare('INSERT INTO media_uploads(path,mime,license,attribution) VALUES (?,?,?,?)').run(path,types[ext],input.license,attribution);
  json(res,201,{path,mime:types[ext],license:input.license,attribution});
}
