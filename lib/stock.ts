import type { createAdminClient } from '@/lib/supabase/admin'

type AdminClient = ReturnType<typeof createAdminClient>

// delta > 0 suma stock (ej. venta eliminada), delta < 0 descuenta (ej. venta nueva)
export type StockDelta = { product_id: string | null; size: string; delta: number }

// Aplica cambios al stock (jsonb { talle: cantidad }) de cada producto.
// Solo toca talles que el producto ya trackea; nunca deja stock negativo.
export async function applyStockDeltas(admin: AdminClient, deltas: StockDelta[]) {
  const byProduct = new Map<string, Map<string, number>>()
  for (const d of deltas) {
    if (!d.product_id || !d.delta) continue
    const sizes = byProduct.get(d.product_id) ?? new Map<string, number>()
    sizes.set(d.size, (sizes.get(d.size) ?? 0) + d.delta)
    byProduct.set(d.product_id, sizes)
  }
  if (byProduct.size === 0) return

  const { data: products, error } = await admin
    .from('products')
    .select('id, stock')
    .in('id', [...byProduct.keys()])
  if (error || !products) return

  await Promise.all(
    products.map((p: { id: string; stock: Record<string, number> | null }) => {
      const changes = byProduct.get(p.id)
      if (!changes) return Promise.resolve()
      const stock: Record<string, number> = { ...(p.stock ?? {}) }
      let changed = false
      for (const [size, delta] of changes) {
        if (delta !== 0 && typeof stock[size] === 'number') {
          stock[size] = Math.max(0, stock[size] + delta)
          changed = true
        }
      }
      if (!changed) return Promise.resolve()
      return admin.from('products').update({ stock }).eq('id', p.id)
    })
  )
}
