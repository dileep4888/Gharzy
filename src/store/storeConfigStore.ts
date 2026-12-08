import { create } from 'zustand';
import type { StoreConfig } from '../types/store';

interface StoreConfigState {
  config: StoreConfig | null;
  loaded: boolean;
  fetchConfig: () => Promise<void>;
}

const DEFAULT_CONFIG: StoreConfig = {
  storeName: 'Gharzy',
  tagline: 'Smart finds for your ghar.',
  currency: 'INR',
  supportWhatsapp: '919876543210',
  supportEmail: 'support@gharzy.in',
  businessAddress: 'Gharzy Home Essentials, Bengaluru, India',
  grievanceOfficerName: 'Ananya Deshmukh',
  grievanceOfficerEmail: 'grievance@gharzy.in',
  razorpayConfigured: false,
  settings: {
    free_shipping_threshold: 499,
    shipping_fee: 49,
    cod_fee: 29,
  },
};

export const useStoreConfig = create<StoreConfigState>((set, get) => ({
  config: DEFAULT_CONFIG,
  loaded: false,
  fetchConfig: async () => {
    if (get().loaded) return;
    try {
      const res = await fetch('/api/store-config');
      if (!res.ok) return;
      const data = (await res.json()) as StoreConfig;
      set({ config: data, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
}));
