import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, Product } from '../types/store';

interface CartState {
  items: CartItem[];
  isDrawerOpen: boolean;
  lastAddedAt: number;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (product: Product, quantity?: number, openDrawer?: boolean) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  removeItem: (productId: number) => void;
  clearCart: () => void;
  syncStockFromProducts: (products: Product[]) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      isDrawerOpen: false,
      lastAddedAt: 0,

      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false }),

      addItem: (product, quantity = 1, shouldOpenDrawer = true) => {
        if (product.stock <= 0) return;
        const current = get().items;
        const existing = current.find((item) => item.productId === product.id);
        const primaryImg = product.images[0]?.url || '';

        let nextItems: CartItem[];
        if (existing) {
          const nextQty = Math.min(product.stock, existing.quantity + quantity);
          nextItems = current.map((item) =>
            item.productId === product.id
              ? {
                  ...item,
                  price: product.price,
                  mrp: product.mrp,
                  stock: product.stock,
                  image: primaryImg,
                  quantity: nextQty,
                }
              : item
          );
        } else {
          nextItems = [
            ...current,
            {
              productId: product.id,
              slug: product.slug,
              name: product.name,
              price: product.price,
              mrp: product.mrp,
              image: primaryImg,
              stock: product.stock,
              quantity: Math.min(product.stock, Math.max(1, quantity)),
            },
          ];
        }

        set({
          items: nextItems,
          lastAddedAt: Date.now(),
          isDrawerOpen: shouldOpenDrawer ? true : get().isDrawerOpen,
        });
      },

      updateQuantity: (productId, quantity) => {
        if (quantity <= 0) {
          set({ items: get().items.filter((i) => i.productId !== productId) });
          return;
        }
        set({
          items: get().items.map((item) =>
            item.productId === productId
              ? { ...item, quantity: Math.min(item.stock, quantity) }
              : item
          ),
        });
      },

      removeItem: (productId) => {
        set({ items: get().items.filter((i) => i.productId !== productId) });
      },

      clearCart: () => set({ items: [] }),

      syncStockFromProducts: (products) => {
        const byId = new Map(products.map((p) => [p.id, p]));
        set({
          items: get()
            .items.map((item) => {
              const fresh = byId.get(item.productId);
              if (!fresh || !fresh.is_active) return null;
              return {
                ...item,
                name: fresh.name,
                price: fresh.price,
                mrp: fresh.mrp,
                stock: fresh.stock,
                quantity: fresh.stock > 0 ? Math.min(item.quantity, fresh.stock) : 0,
              };
            })
            .filter((x): x is CartItem => x !== null && x.quantity > 0),
        });
      },
    }),
    {
      name: 'gharzy_cart_v1',
      partialize: (state) => ({ items: state.items }),
    }
  )
);
