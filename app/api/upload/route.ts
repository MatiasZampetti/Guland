import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/supabase/require-admin'
import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { IMAGE_VARIANTS } from '@/lib/image-variants'

export async function POST(request: Request) {
  const { error: authError } = await requireAdmin()
  if (authError) return authError

  const formData = await request.formData()
  const file = formData.get('file') as File
  const bucket = formData.get('bucket') as string ?? 'products'

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

  const inputBuffer = Buffer.from(await file.arrayBuffer())

  // Generamos 3 versiones WebP (400/800/1600). lib/image-loader.ts elige la que
  // corresponde a cada pantalla, así no se descarga la foto grande en las miniaturas.
  let variants: { width: number; body: Buffer }[]
  try {
    variants = await Promise.all(
      IMAGE_VARIANTS.map(async (width) => ({
        width,
        body: await sharp(inputBuffer)
          .rotate() // respeta la orientación EXIF
          .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer(),
      }))
    )
  } catch {
    return NextResponse.json(
      { error: 'Formato de imagen no soportado. Subí JPG, PNG o WEBP.' },
      { status: 400 }
    )
  }

  const baseName = `${Date.now()}-${Math.random().toString(36).slice(2)}`

  const admin = createAdminClient()
  for (const { width, body } of variants) {
    const { error } = await admin.storage
      .from(bucket)
      .upload(`${baseName}-${width}.webp`, body, {
        contentType: 'image/webp',
        // El nombre es único y nunca se sobrescribe: el navegador/CDN puede cachearla 1 año.
        cacheControl: '31536000',
        upsert: false,
      })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // En la base se guarda la versión grande; el loader deriva las otras desde esta URL.
  const { data: { publicUrl } } = admin.storage.from(bucket).getPublicUrl(`${baseName}-1600.webp`)
  return NextResponse.json({ url: publicUrl }, { status: 201 })
}
