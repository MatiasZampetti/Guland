'use client'

// Loader de next/image que NO usa el optimizador de Vercel (cuota de 5.000/mes en Hobby)
// ni transforma en Supabase. Elige una de las versiones pre-generadas al subir la foto:
//   <nombre>-400.webp, <nombre>-800.webp, <nombre>-1600.webp
// Así cada pantalla descarga solo el tamaño que necesita y baja el egress de Supabase.
// Las versiones se generan en app/api/upload/route.ts (y para fotos viejas con
// scripts/generate-image-variants.mjs).

import { IMAGE_VARIANTS } from './image-variants'

const STORAGE_PATH = '.supabase.co/storage/v1/object/public/'

export default function supabaseVariantLoader({ src, width }: { src: string; width: number; quality?: number }) {
  // Imágenes locales (/public) u otros dominios: se sirven tal cual.
  if (!src.includes(STORAGE_PATH)) return src.startsWith('/') ? `${src}?w=${width}` : src

  const variant = IMAGE_VARIANTS.find((v) => v >= width) ?? IMAGE_VARIANTS[IMAGE_VARIANTS.length - 1]
  const base = src.replace(/(-(?:400|800|1600))?\.[a-z0-9]+$/i, '')
  return `${base}-${variant}.webp`
}
