'use client'

import { useState, useEffect, useRef } from 'react'
import { CheckCircle, Plus, X, Search, Trash2, Pencil } from 'lucide-react'

type MetodoPago = 'efectivo' | 'transferencia' | 'tarjeta'

interface DBSale {
  id: string
  product_id: string | null
  product_name: string
  customer_name: string
  size: string
  quantity: number
  unit_price: number
  total: number
  payment_method: MetodoPago
  created_at: string
}

interface DBProduct {
  id: string
  name: string
  price: number
  sizes: string[]
  stock?: Record<string, number> | null
}

interface CartItem {
  productoId: string
  productoNombre: string
  talle: string
  cantidad: number
  precioUnitario: number
}

const metodoLabels: Record<MetodoPago, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
}

const metodoBadge: Record<MetodoPago, string> = {
  efectivo: 'bg-green-100 text-green-700',
  transferencia: 'bg-blue-100 text-blue-700',
  tarjeta: 'bg-purple-100 text-purple-700',
}

const emptyDraft = {
  productoId: '',
  productoNombre: '',
  talle: '',
  cantidad: 1,
  precioUnitario: 0,
}

export default function AdminVentasPage() {
  const [showForm, setShowForm] = useState(false)
  const [cliente, setCliente] = useState('')
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo')
  const [cart, setCart] = useState<CartItem[]>([])
  const [draft, setDraft] = useState(emptyDraft)
  const [productSearch, setProductSearch] = useState('')
  const [showProductDropdown, setShowProductDropdown] = useState(false)
  const [ventas, setVentas] = useState<DBSale[]>([])
  const [products, setProducts] = useState<DBProduct[]>([])
  const [lastVentaSummary, setLastVentaSummary] = useState<{ items: number; total: number; metodo: MetodoPago } | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [stockWarning, setStockWarning] = useState<string | null>(null)
  const searchRef = useRef<HTMLDivElement>(null)

  const [cashDiscount, setCashDiscount] = useState(15)

  // Editar / eliminar ventas
  const [editing, setEditing] = useState<DBSale | null>(null)
  const [editForm, setEditForm] = useState({ customer_name: '', payment_method: 'efectivo' as MetodoPago, size: '', quantity: 1, unit_price: 0 })
  const [deleting, setDeleting] = useState<DBSale | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function refreshProducts() {
    const data = await fetch('/api/products').then(r => r.json()).catch(() => null)
    if (Array.isArray(data)) {
      setProducts(data.map((p: DBProduct) => ({ id: p.id, name: p.name, price: p.price, sizes: p.sizes, stock: p.stock ?? {} })))
    }
  }

  function openEdit(v: DBSale) {
    setEditing(v)
    setActionError(null)
    setEditForm({ customer_name: v.customer_name, payment_method: v.payment_method, size: v.size, quantity: v.quantity, unit_price: v.unit_price })
  }

  const editProduct = editing?.product_id ? products.find(p => p.id === editing.product_id) : undefined
  const editSizes = editing
    ? (editProduct && !editProduct.sizes.includes(editing.size) ? [editing.size, ...editProduct.sizes] : editProduct?.sizes ?? [editing.size])
    : []
  // Stock disponible para la edición: stock actual + lo que esta venta ya tenía tomado de ese talle
  const editStockBase = editForm.size ? editProduct?.stock?.[editForm.size] : undefined
  const editStockDisponible = editStockBase === undefined
    ? undefined
    : editStockBase + (editing && editForm.size === editing.size ? editing.quantity : 0)

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!editing) return
    if (editStockDisponible !== undefined && editForm.quantity > editStockDisponible) {
      setActionError(`No hay stock suficiente en talle ${editForm.size}. Disponible: ${editStockDisponible}.`)
      return
    }
    setActionBusy(true)
    setActionError(null)
    const res = await fetch(`/api/sales/${editing.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editForm),
    })
    if (res.ok) {
      const updated = await res.json() as DBSale
      setVentas(prev => prev.map(v => v.id === updated.id ? updated : v))
      setEditing(null)
      refreshProducts()
    } else {
      const data = await res.json().catch(() => null)
      setActionError(data?.error ?? 'No se pudo guardar la venta')
    }
    setActionBusy(false)
  }

  async function handleDelete() {
    if (!deleting) return
    setActionBusy(true)
    setActionError(null)
    const res = await fetch(`/api/sales/${deleting.id}`, { method: 'DELETE' })
    if (res.ok) {
      const deletedId = deleting.id
      setVentas(prev => prev.filter(v => v.id !== deletedId))
      setDeleting(null)
      refreshProducts()
    } else {
      const data = await res.json().catch(() => null)
      setActionError(data?.error ?? 'No se pudo eliminar la venta')
    }
    setActionBusy(false)
  }

  useEffect(() => {
    Promise.all([
      fetch('/api/sales').then(r => r.json()),
      fetch('/api/products').then(r => r.json()),
      fetch('/api/settings').then(r => r.json()),
    ]).then(([salesData, productsData, settingsData]) => {
      setVentas(Array.isArray(salesData) ? salesData : [])
      setProducts((Array.isArray(productsData) ? productsData : []).map((p: DBProduct) => ({
        id: p.id, name: p.name, price: p.price, sizes: p.sizes, stock: p.stock ?? {},
      })))
      setCashDiscount(settingsData?.settings?.cashDiscountPercent ?? 15)
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  function getPrice(base: number, metodo: MetodoPago): number {
    if (metodo === 'efectivo' || metodo === 'transferencia') {
      return Math.round(base * (1 - cashDiscount / 100))
    }
    return base
  }

  const selectedProduct = products.find((p) => p.id === draft.productoId)

  const filteredProducts = productSearch.trim() === ''
    ? products.slice(0, 8)
    : products.filter((p) => p.name.toLowerCase().includes(productSearch.toLowerCase())).slice(0, 8)

  const cartTotal = cart.reduce((s, it) => s + it.precioUnitario * it.cantidad, 0)
  const draftTotal = draft.precioUnitario * draft.cantidad

  // Stock total del talle elegido (undefined = el producto no trackea stock para ese talle)
  const stockTalle = draft.talle ? selectedProduct?.stock?.[draft.talle] : undefined
  // Unidades del mismo producto+talle ya cargadas en el carrito
  const enCarrito = cart
    .filter((it) => it.productoId === draft.productoId && it.talle === draft.talle)
    .reduce((s, it) => s + it.cantidad, 0)
  // Stock disponible para el draft actual (undefined = sin límite conocido)
  const stockDisponible = stockTalle === undefined ? undefined : Math.max(0, stockTalle - enCarrito)

  function selectProduct(p: DBProduct) {
    setDraft({
      productoId: p.id,
      productoNombre: p.name,
      talle: '',
      cantidad: 1,
      precioUnitario: getPrice(p.price, metodoPago),
    })
    setProductSearch(p.name)
    setShowProductDropdown(false)
  }

  function clearDraft() {
    setDraft(emptyDraft)
    setProductSearch('')
  }

  function addToCart() {
    if (!draft.productoId || !draft.talle || draft.cantidad < 1) return
    if (stockDisponible !== undefined && draft.cantidad > stockDisponible) {
      setStockWarning(
        `No hay más stock de "${draft.productoNombre}" en talle ${draft.talle}. ` +
        `Stock disponible: ${stockDisponible}${enCarrito > 0 ? ` (ya tenés ${enCarrito} en esta venta)` : ''}.`
      )
      return
    }
    setCart((prev) => [...prev, { ...draft }])
    clearDraft()
  }

  function removeCartItem(index: number) {
    setCart((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!cliente) return

    // Auto-agregar draft pendiente si está completo
    const itemsToSend: CartItem[] = [...cart]
    if (draft.productoId && draft.talle && draft.cantidad >= 1) {
      itemsToSend.push({ ...draft })
    }
    if (itemsToSend.length === 0) return

    setSubmitting(true)
    const res = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: cliente,
        payment_method: metodoPago,
        items: itemsToSend.map((it) => ({
          product_id: it.productoId,
          product_name: it.productoNombre,
          size: it.talle,
          quantity: it.cantidad,
          unit_price: it.precioUnitario,
        })),
      }),
    })

    if (res.ok) {
      const nuevas = await res.json() as DBSale[]
      setVentas((prev) => [...nuevas.slice().reverse(), ...prev])
      const total = nuevas.reduce((s, v) => s + v.total, 0)
      setLastVentaSummary({ items: nuevas.length, total, metodo: metodoPago })
      setCart([])
      clearDraft()
      setCliente('')
      setShowForm(false)
    }
    setSubmitting(false)
  }

  const inputClass = 'w-full rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-400 transition-colors'
  const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5'

  return (
    <div className="p-4 sm:p-6 md:p-8">

      {/* Popup: sin stock */}
      {stockWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setStockWarning(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900">Sin stock suficiente</h3>
            <p className="mt-2 text-sm text-gray-600">{stockWarning}</p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setStockWarning(null)}
                className="rounded-lg bg-[#0f0f0f] px-4 py-2 text-xs font-semibold tracking-wider text-white hover:bg-gray-800 transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: editar venta */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !actionBusy && setEditing(null)}>
          <form onSubmit={handleEditSubmit} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Editar venta</h3>
                <p className="mt-0.5 text-xs text-gray-400">{editing.product_name} · <span className="font-mono">{editing.id.slice(0, 8)}</span></p>
              </div>
              <button type="button" onClick={() => setEditing(null)} disabled={actionBusy} className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className={labelClass}>Cliente</label>
                <input value={editForm.customer_name} onChange={(e) => setEditForm({ ...editForm, customer_name: e.target.value })} className={inputClass} required />
              </div>

              <div>
                <label className={labelClass}>Método de pago</label>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(metodoLabels) as MetodoPago[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEditForm({ ...editForm, payment_method: m })}
                      className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                        editForm.payment_method === m ? 'border-black bg-black text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {metodoLabels[m]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Talle</label>
                  <select value={editForm.size} onChange={(e) => setEditForm({ ...editForm, size: e.target.value })} className={inputClass}>
                    {editSizes.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Cantidad</label>
                  <input
                    type="number"
                    min={1}
                    value={editForm.quantity}
                    onChange={(e) => setEditForm({ ...editForm, quantity: Math.max(1, parseInt(e.target.value) || 1) })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Precio u. ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.unit_price}
                    onChange={(e) => setEditForm({ ...editForm, unit_price: parseInt(e.target.value) || 0 })}
                    className={inputClass}
                  />
                </div>
              </div>
              {editStockDisponible !== undefined && (
                <p className={`-mt-2 text-[11px] ${editForm.quantity > editStockDisponible ? 'text-red-500' : 'text-gray-400'}`}>
                  {editStockDisponible} disponible{editStockDisponible === 1 ? '' : 's'} en talle {editForm.size} (contando esta venta)
                </p>
              )}

              <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Total</p>
                <p className="text-lg font-bold text-gray-900">${(editForm.unit_price * editForm.quantity).toLocaleString('es-AR')}</p>
              </div>

              {actionError && <p className="text-sm text-red-600">{actionError}</p>}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setEditing(null)} disabled={actionBusy} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:border-gray-400">
                Cancelar
              </button>
              <button type="submit" disabled={actionBusy || !editForm.customer_name.trim()} className="rounded-lg bg-[#0f0f0f] px-4 py-2 text-xs font-semibold tracking-wider text-white hover:bg-gray-800 disabled:opacity-40">
                {actionBusy ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: eliminar venta */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !actionBusy && setDeleting(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900">¿Eliminar esta venta?</h3>
            <p className="mt-2 text-sm text-gray-600">
              {deleting.customer_name} · {deleting.product_name} (talle {deleting.size}) ×{deleting.quantity} ·{' '}
              <strong>${deleting.total.toLocaleString('es-AR')}</strong>
            </p>
            <p className="mt-2 text-xs text-gray-400">Las unidades vuelven al stock. Esta acción no se puede deshacer.</p>
            {actionError && <p className="mt-3 text-sm text-red-600">{actionError}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleting(null)} disabled={actionBusy} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:border-gray-400">
                Cancelar
              </button>
              <button type="button" onClick={handleDelete} disabled={actionBusy} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold tracking-wider text-white hover:bg-red-700 disabled:opacity-40">
                {actionBusy ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Registrar venta</h1>
          <p className="mt-0.5 text-sm text-gray-400">Cada venta queda registrada en el historial</p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v)
            setLastVentaSummary(null)
            if (showForm) {
              setCart([])
              clearDraft()
              setCliente('')
            }
          }}
          className="flex items-center gap-2 rounded-lg bg-[#0f0f0f] px-4 py-2.5 text-xs font-semibold tracking-wider text-white hover:bg-gray-800 transition-colors min-h-[44px]"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cancelar' : 'Nueva venta'}
        </button>
      </div>

      {/* Success banner */}
      {lastVentaSummary && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3.5">
          <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
          <div>
            <p className="text-sm font-semibold text-green-800">Venta registrada con éxito</p>
            <p className="text-xs text-green-600 mt-0.5">
              {lastVentaSummary.items} {lastVentaSummary.items === 1 ? 'ítem' : 'ítems'} ·{' '}
              <strong>${lastVentaSummary.total.toLocaleString('es-AR')}</strong> · {metodoLabels[lastVentaSummary.metodo]}
            </p>
          </div>
        </div>
      )}

      {/* Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="mb-8 rounded-xl bg-white p-5 sm:p-6 shadow-sm">
          <h2 className="mb-5 text-sm font-semibold text-gray-900">Nueva venta</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Cliente</label>
              <input
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                placeholder="Nombre del cliente"
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className={labelClass}>Método de pago</label>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(metodoLabels) as MetodoPago[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMetodoPago(m)
                      if (draft.productoId) {
                        const prod = products.find(p => p.id === draft.productoId)
                        if (prod) setDraft(d => ({ ...d, precioUnitario: getPrice(prod.price, m) }))
                      }
                      setCart(prev => prev.map(it => {
                        const prod = products.find(p => p.id === it.productoId)
                        return prod ? { ...it, precioUnitario: getPrice(prod.price, m) } : it
                      }))
                    }}
                    className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      metodoPago === m
                        ? 'border-black bg-black text-white'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    {metodoLabels[m]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Carrito */}
          {cart.length > 0 && (
            <div className="mt-6">
              <label className={labelClass}>Productos agregados ({cart.length})</label>
              <div className="rounded-lg border border-gray-200 bg-gray-50 divide-y divide-gray-200">
                {cart.map((it, idx) => (
                  <div key={idx} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{it.productoNombre}</p>
                      <p className="text-xs text-gray-500">Talle {it.talle} · ×{it.cantidad} · ${it.precioUnitario.toLocaleString('es-AR')} c/u</p>
                    </div>
                    <p className="text-sm font-semibold text-gray-900 shrink-0">
                      ${(it.precioUnitario * it.cantidad).toLocaleString('es-AR')}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeCartItem(idx)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Draft product */}
          <div className="mt-6 rounded-lg border border-dashed border-gray-300 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
              {cart.length === 0 ? 'Producto' : 'Agregar otro producto'}
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

              <div className="sm:col-span-2 lg:col-span-3" ref={searchRef}>
                <label className={labelClass}>Buscar producto</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                  <input
                    value={productSearch}
                    onChange={(e) => {
                      setProductSearch(e.target.value)
                      setShowProductDropdown(true)
                      if (e.target.value === '') {
                        setDraft(emptyDraft)
                      }
                    }}
                    onFocus={() => setShowProductDropdown(true)}
                    placeholder={loading ? 'Cargando...' : 'Escribí para buscar...'}
                    disabled={loading}
                    className="w-full rounded-lg border border-gray-200 bg-white pl-9 pr-4 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-400 transition-colors"
                    autoComplete="off"
                  />
                  {showProductDropdown && filteredProducts.length > 0 && (
                    <div className="absolute z-10 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                      {filteredProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => selectProduct(p)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-gray-50 transition-colors"
                        >
                          <span className="text-gray-900 truncate">{p.name}</span>
                          <span className="shrink-0 text-xs font-semibold text-gray-500">${getPrice(p.price, metodoPago).toLocaleString('es-AR')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {showProductDropdown && productSearch && filteredProducts.length === 0 && (
                    <div className="absolute z-10 mt-1 w-full rounded-lg border border-gray-200 bg-white px-4 py-3 text-xs text-gray-400 shadow-lg">
                      Sin coincidencias
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className={labelClass}>Talle</label>
                <select
                  value={draft.talle}
                  onChange={(e) => {
                    const talle = e.target.value
                    // Al cambiar de talle, ajustar la cantidad si supera el stock de ese talle
                    const stockNuevo = talle ? selectedProduct?.stock?.[talle] : undefined
                    const yaEnCarrito = cart
                      .filter((it) => it.productoId === draft.productoId && it.talle === talle)
                      .reduce((s, it) => s + it.cantidad, 0)
                    const disp = stockNuevo === undefined ? undefined : Math.max(0, stockNuevo - yaEnCarrito)
                    setDraft({ ...draft, talle, cantidad: disp === undefined ? draft.cantidad : Math.min(draft.cantidad, Math.max(1, disp)) })
                  }}
                  className={inputClass}
                  disabled={!selectedProduct}
                >
                  <option value="">Seleccionar...</option>
                  {selectedProduct?.sizes.map((s: string) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Cantidad</label>
                <input
                  type="number"
                  min={1}
                  max={stockDisponible ?? 99}
                  value={draft.cantidad}
                  onChange={(e) => {
                    const pedida = Math.max(1, parseInt(e.target.value) || 1)
                    if (stockDisponible !== undefined && pedida > stockDisponible) {
                      setStockWarning(
                        `No hay más stock de "${draft.productoNombre}" en talle ${draft.talle}. ` +
                        `Stock disponible: ${stockDisponible}${enCarrito > 0 ? ` (ya tenés ${enCarrito} en esta venta)` : ''}.`
                      )
                      setDraft({ ...draft, cantidad: Math.max(1, stockDisponible) })
                      return
                    }
                    setDraft({ ...draft, cantidad: pedida })
                  }}
                  className={inputClass}
                  disabled={!selectedProduct}
                />
                {draft.talle && stockDisponible !== undefined && (
                  <p className={`mt-1.5 text-[11px] ${stockDisponible === 0 ? 'text-red-500' : 'text-gray-400'}`}>
                    {stockDisponible === 0 ? 'Sin stock disponible' : `${stockDisponible} disponible${stockDisponible === 1 ? '' : 's'} en talle ${draft.talle}`}
                  </p>
                )}
              </div>

              <div>
                <label className={labelClass}>Precio unitario ($)</label>
                <input
                  type="number"
                  min={0}
                  value={draft.precioUnitario}
                  onChange={(e) => setDraft({ ...draft, precioUnitario: parseInt(e.target.value) || 0 })}
                  className={inputClass}
                  disabled={!selectedProduct}
                />
              </div>
            </div>

            {draft.productoId && draft.talle && (
              <div className="mt-4 text-xs text-gray-500">
                Subtotal: <span className="font-semibold text-gray-900">${draftTotal.toLocaleString('es-AR')}</span>
              </div>
            )}
          </div>

          {/* Total */}
          <div className="mt-6 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-4 py-3.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Total venta</p>
              <p className="mt-0.5 text-xs text-gray-400">
                {cart.length} {cart.length === 1 ? 'ítem agregado' : 'ítems agregados'}
                {draft.productoId && draft.talle && ' + 1 sin agregar'}
              </p>
            </div>
            <p className="text-2xl font-bold text-gray-900">
              ${(cartTotal + (draft.productoId && draft.talle ? draftTotal : 0)).toLocaleString('es-AR')}
            </p>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={addToCart}
              disabled={!draft.productoId || !draft.talle || draft.cantidad < 1}
              className="flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:border-black hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              Agregar producto
            </button>
            <button
              type="submit"
              disabled={!cliente || (cart.length === 0 && (!draft.productoId || !draft.talle)) || submitting}
              className="rounded-lg bg-[#0f0f0f] px-6 py-2.5 text-sm font-semibold tracking-wide text-white transition-colors hover:bg-gray-800 disabled:opacity-40"
            >
              {submitting ? 'Registrando...' : 'Registrar venta'}
            </button>
          </div>
        </form>
      )}

      {/* Sales history */}
      <div className="rounded-xl bg-white shadow-sm overflow-hidden">
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-gray-900">Historial de ventas</h2>
          <p className="text-xs text-gray-400 mt-0.5">{ventas.length} ventas registradas</p>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-gray-400">Cargando...</div>
        ) : ventas.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">No hay ventas registradas aún.</div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="sm:hidden divide-y divide-gray-50">
              {ventas.map((v) => (
                <div key={v.id} className="px-5 py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-mono text-gray-400">{v.id.slice(0, 8)}</p>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${metodoBadge[v.payment_method] ?? 'bg-gray-100 text-gray-700'}`}>
                      {metodoLabels[v.payment_method] ?? v.payment_method}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-gray-900">{v.customer_name}</p>
                  <p className="text-xs text-gray-500">{v.product_name} · Talle {v.size} · ×{v.quantity}</p>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-400">{new Date(v.created_at).toLocaleDateString('es-AR')}</p>
                    <p className="text-sm font-bold text-gray-900">${v.total.toLocaleString('es-AR')}</p>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => openEdit(v)} className="flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-gray-400">
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                    <button type="button" onClick={() => { setActionError(null); setDeleting(v) }} className="flex items-center gap-1.5 rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-50">
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">ID</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Cliente</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Producto</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Cant.</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Total</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Pago</th>
                    <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Fecha</th>
                    <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-400">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {ventas.map((v) => (
                    <tr key={v.id} className="hover:bg-gray-50/60 transition-colors">
                      <td className="px-5 py-3.5 text-xs font-mono text-gray-500">{v.id.slice(0, 8)}</td>
                      <td className="px-5 py-3.5 text-sm font-medium text-gray-900">{v.customer_name}</td>
                      <td className="px-5 py-3.5">
                        <p className="text-sm text-gray-700">{v.product_name}</p>
                        <p className="text-xs text-gray-400">Talle {v.size}</p>
                      </td>
                      <td className="px-5 py-3.5 text-sm text-gray-600">{v.quantity}</td>
                      <td className="px-5 py-3.5 text-sm font-bold text-gray-900">${v.total.toLocaleString('es-AR')}</td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${metodoBadge[v.payment_method] ?? 'bg-gray-100 text-gray-700'}`}>
                          {metodoLabels[v.payment_method] ?? v.payment_method}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-gray-400">
                        {new Date(v.created_at).toLocaleDateString('es-AR')}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => openEdit(v)} title="Editar venta" className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => { setActionError(null); setDeleting(v) }} title="Eliminar venta" className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
