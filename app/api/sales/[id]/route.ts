import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/supabase/require-admin'
import { applyStockDeltas } from '@/lib/stock'
import { NextResponse } from 'next/server'

const PAYMENT_METHODS = ['efectivo', 'transferencia', 'tarjeta']

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requireAdmin()
  if (authError) return authError

  const { id } = await params
  const body = await request.json()
  const admin = createAdminClient()

  const { data: current, error: fetchError } = await admin
    .from('sales')
    .select('*')
    .eq('id', id)
    .single()
  if (fetchError || !current) {
    return NextResponse.json({ error: 'Venta no encontrada' }, { status: 404 })
  }

  const customer_name = typeof body.customer_name === 'string' ? body.customer_name.trim() : current.customer_name
  const payment_method = body.payment_method ?? current.payment_method
  const size = typeof body.size === 'string' ? body.size : current.size
  const quantity = body.quantity !== undefined ? Number(body.quantity) : current.quantity
  const unit_price = body.unit_price !== undefined ? Number(body.unit_price) : current.unit_price

  if (!customer_name || !size) {
    return NextResponse.json({ error: 'Faltan campos requeridos' }, { status: 400 })
  }
  if (!PAYMENT_METHODS.includes(payment_method)) {
    return NextResponse.json({ error: 'Método de pago inválido' }, { status: 400 })
  }
  if (!Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(unit_price) || unit_price < 0) {
    return NextResponse.json({ error: 'Cantidad o precio inválidos' }, { status: 400 })
  }

  const { data, error } = await admin
    .from('sales')
    .update({ customer_name, payment_method, size, quantity, unit_price, total: unit_price * quantity })
    .eq('id', id)
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Devolver lo vendido antes y descontar lo nuevo (se netea si el talle no cambió)
  if (size !== current.size || quantity !== current.quantity) {
    await applyStockDeltas(admin, [
      { product_id: current.product_id, size: current.size, delta: current.quantity },
      { product_id: current.product_id, size, delta: -quantity },
    ])
  }

  return NextResponse.json(data)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requireAdmin()
  if (authError) return authError

  const { id } = await params
  const admin = createAdminClient()

  const { data: sale, error } = await admin
    .from('sales')
    .delete()
    .eq('id', id)
    .select()
    .single()
  if (error || !sale) {
    return NextResponse.json({ error: error?.message ?? 'Venta no encontrada' }, { status: 404 })
  }

  // Devolver al stock lo que se había vendido
  await applyStockDeltas(admin, [{ product_id: sale.product_id, size: sale.size, delta: sale.quantity }])

  return new NextResponse(null, { status: 204 })
}
