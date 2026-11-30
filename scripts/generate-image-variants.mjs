// Genera las versiones -400/-800/-1600.webp para las fotos que ya estaban subidas
// antes del loader propio (lib/image-loader.ts). Solo AGREGA archivos nuevos a
// Supabase Storage: no borra ni modifica los originales, ni toca la base de datos.
//
// Uso:
//   node scripts/generate-image-variants.mjs           → simulación (no escribe nada)
//   node scripts/generate-image-variants.mjs --apply   → sube las versiones
//
// ⚠️ La base local es la misma que producción.

import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import fs from 'node:fs'

const APPLY = process.argv.includes('--apply')
const VARIANTS = [400, 800, 1600]
const MARK = '/storage/v1/object/public/'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')])
)
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

// URLs de imágenes en uso (las huérfanas de Storage se ignoran)
const [{ data: products, error: e1 }, { data: categories, error: e2 }] = await Promise.all([
  supabase.from('products').select('images'),
  supabase.from('categories').select('image_url'),
])
if (e1 || e2) throw e1 ?? e2

const urls = new Set([
  ...products.flatMap((p) => p.images ?? []),
  ...categories.map((c) => c.image_url).filter(Boolean),
])

// Archivos existentes por bucket, para saltear lo ya generado
const existing = {}
async function listBucket(bucket) {
  if (existing[bucket]) return existing[bucket]
  const names = new Set()
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list('', { limit: 1000, offset })
    if (error) throw error
    data.forEach((f) => names.add(f.name))
    if (data.length < 1000) break
  }
  return (existing[bucket] = names)
}

let done = 0, skipped = 0, failed = 0, bytesOriginal = 0, bytesSmall = 0
for (const url of urls) {
  const i = url.indexOf(MARK)
  if (i === -1) { skipped++; continue } // no es de Supabase Storage (ej: unsplash)
  const [bucket, ...rest] = decodeURIComponent(url.slice(i + MARK.length)).split('/')
  const path = rest.join('/')
  const base = path.replace(/(-(?:400|800|1600))?\.[a-z0-9]+$/i, '')
  const files = await listBucket(bucket)
  const missing = VARIANTS.filter((w) => !files.has(`${base}-${w}.webp`))
  if (missing.length === 0) { skipped++; continue }

  try {
    const { data: blob, error } = await supabase.storage.from(bucket).download(path)
    if (error) throw error
    const input = Buffer.from(await blob.arrayBuffer())
    bytesOriginal += input.length
    for (const width of missing) {
      const body = await sharp(input)
        .rotate()
        .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer()
      if (width === 400) bytesSmall += body.length
      if (APPLY) {
        const { error: upErr } = await supabase.storage.from(bucket).upload(`${base}-${width}.webp`, body, {
          contentType: 'image/webp',
          cacheControl: '31536000',
          upsert: true,
        })
        if (upErr) throw upErr
      }
    }
    done++
    console.log(`${APPLY ? 'OK ' : 'sim'} ${bucket}/${path} → ${missing.join(', ')}`)
  } catch (err) {
    failed++
    console.error(`ERROR ${bucket}/${path}: ${err.message ?? err}`)
  }
}

console.log(`\n${APPLY ? 'Aplicado' : 'Simulación (usar --apply para subir)'}: ${done} procesadas, ${skipped} salteadas, ${failed} con error`)
if (done) console.log(`Peso promedio: original ${(bytesOriginal / done / 1e3).toFixed(0)} KB → versión 400px ${(bytesSmall / done / 1e3).toFixed(0)} KB`)
if (failed) process.exitCode = 1
