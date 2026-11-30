// Anchos de las versiones que se generan para cada foto subida a Supabase Storage.
// Usado por app/api/upload/route.ts (las genera) y lib/image-loader.ts (las elige).
// Si se cambia, actualizar también el regex de lib/image-loader.ts y
// scripts/generate-image-variants.mjs.
export const IMAGE_VARIANTS = [400, 800, 1600] as const
