import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  CheckCircle2,
  Code2,
  DownloadCloud,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Product, ProductDisplayOptions } from '../types/store';
import { ProductImageFrame } from './ProductImageFrame';

type MarketplacePlatform = 'amazon' | 'flipkart' | 'meesho';

interface DraftImage {
  url: string;
  alt_text: string;
}

interface ProductDraft {
  platform?: MarketplacePlatform;
  sourceUrl?: string;
  name: string;
  slug: string;
  category: string;
  short_description: string;
  long_description: string;
  features: string[];
  price: number;
  mrp: number;
  stock: number;
  rating: number;
  tags: string[];
  country_of_origin: string;
  manufacturer: string;
  is_active: boolean;
  mirrorImages: boolean;
  display_options: ProductDisplayOptions;
  images: DraftImage[];
}

const CATEGORIES = [
  'Personal Care',
  'Home Care',
  'Bathroom & Kitchen',
  'Home Lighting',
  'Home Gadgets',
  'Kitchen & Dining',
  'Home & Personal Care',
];

function slugifyClient(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function detectUrlPlatformLabel(rawUrl: string): MarketplacePlatform | null {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('amazon.') || lower.includes('amzn.') || lower.includes('a.co/')) {
    return 'amazon';
  }
  if (lower.includes('flipkart.') || lower.includes('fkrt.')) {
    return 'flipkart';
  }
  if (lower.includes('meesho.')) {
    return 'meesho';
  }
  return null;
}

const EMPTY_DRAFT: ProductDraft = {
  name: '',
  slug: '',
  category: 'Home & Personal Care',
  short_description: '',
  long_description: '',
  features: [
    'Quality-checked for everyday Indian home use',
    'Dispatched quickly across 19,000+ Indian pincodes',
  ],
  price: 299,
  mrp: 499,
  stock: 25,
  rating: 4.7,
  tags: [],
  country_of_origin: 'India',
  manufacturer: 'Gharzy Curated Essentials Pvt. Ltd.',
  is_active: true,
  mirrorImages: true,
  display_options: {
    description_indent: 'none',
    description_align: 'left',
    highlights_indent: 0,
    image_fit: 'smart',
    image_padding: 0,
  },
  images: [],
};

export function AdminProductImportModal({
  initialMode,
  authFetch,
  onClose,
  onImported,
}: {
  initialMode: 'import' | 'manual';
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onImported: (product: Product) => void;
}) {
  const [importUrl, setImportUrl] = useState('');
  const [showHtmlPaste, setShowHtmlPaste] = useState(false);
  const [pastedHtml, setPastedHtml] = useState('');
  const [htmlPlatform, setHtmlPlatform] = useState<'auto' | MarketplacePlatform>('auto');

  const [fetching, setFetching] = useState(false);
  const [fetchFeedback, setFetchFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const [draft, setDraft] = useState<ProductDraft | null>(
    initialMode === 'manual' ? { ...EMPTY_DRAFT } : null
  );
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [scrapingDogConfigured, setScrapingDogConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch('/api/admin/products/import/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { scrapingDogConfigured?: boolean } | null) => {
        if (!cancelled && data && typeof data.scrapingDogConfigured === 'boolean') {
          setScrapingDogConfigured(data.scrapingDogConfigured);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  const detectedPlatform = detectUrlPlatformLabel(importUrl);

  const handleFetchFromMarketplace = async (useHtmlFallback: boolean) => {
    setFetchFeedback(null);
    setSaveError('');

    if (!useHtmlFallback && !importUrl.trim()) {
      setFetchFeedback({
        type: 'error',
        text: 'Paste an Amazon, Flipkart, or Meesho product URL first.',
      });
      return;
    }
    if (useHtmlFallback && pastedHtml.trim().length < 50) {
      setFetchFeedback({
        type: 'error',
        text: 'Paste the product page HTML source before extracting.',
      });
      return;
    }

    setFetching(true);
    try {
      const payload: Record<string, unknown> = {
        url: importUrl.trim(),
      };
      if (useHtmlFallback) {
        payload.html = pastedHtml;
        if (htmlPlatform !== 'auto') {
          payload.platform = htmlPlatform;
        }
      }

      const res = await authFetch('/api/admin/products/import/fetch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        blocked?: boolean;
        message?: string;
        platform?: MarketplacePlatform;
        error?: string;
        product?: Omit<ProductDraft, 'is_active' | 'mirrorImages'>;
      };

      if (!res.ok || !data.product) {
        setFetchFeedback({
          type: 'error',
          text: data.error || 'Unable to fetch product from this link.',
        });
        return;
      }

      setDraft({
        ...data.product,
        is_active: true,
        mirrorImages: true,
        display_options: { ...EMPTY_DRAFT.display_options },
      });
      setSlugEditedManually(false);

      if (data.blocked) {
        setShowHtmlPaste(true);
        setFetchFeedback({
          type: 'warning',
          text:
            data.message ||
            'Marketplace blocked automated fetch. Paste page HTML source or edit the draft below.',
        });
      } else {
        setFetchFeedback({
          type: 'success',
          text: data.message || 'Product details extracted. Review and add to your store.',
        });
      }
    } catch {
      setFetchFeedback({
        type: 'error',
        text: 'Network error while fetching marketplace link.',
      });
    } finally {
      setFetching(false);
    }
  };

  const handleUploadImage = async (file: File) => {
    if (!draft) return;
    setUploadingImage(true);
    setSaveError('');
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        const res = await authFetch('/api/admin/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (res.ok && data.url) {
          setDraft((prev) =>
            prev
              ? {
                  ...prev,
                  images: [
                    ...prev.images,
                    { url: data.url!, alt_text: `${prev.name || 'Product'} photo` },
                  ].slice(0, 6),
                }
              : prev
          );
        } else {
          setSaveError(data.error || 'Image upload failed.');
        }
        setUploadingImage(false);
      };
      reader.readAsDataURL(file);
    } catch {
      setUploadingImage(false);
      setSaveError('Could not read uploaded image.');
    }
  };

  const handleAddImageUrl = () => {
    if (!draft) return;
    const trimmed = newImageUrl.trim();
    if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://') && !trimmed.startsWith('/')) {
      setSaveError('Image URL must start with https:// or /');
      return;
    }
    setSaveError('');
    setDraft({
      ...draft,
      images: [
        ...draft.images,
        { url: trimmed, alt_text: `${draft.name || 'Imported product'} photo` },
      ].slice(0, 6),
    });
    setNewImageUrl('');
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaveError('');

    if (Number(draft.price) > Number(draft.mrp)) {
      setSaveError('Selling price cannot exceed printed MRP.');
      return;
    }

    const cleanFeatures = draft.features.filter((f) => f.trim().length >= 2);
    if (cleanFeatures.length === 0) {
      setSaveError('Add at least one bullet feature.');
      return;
    }

    setSaving(true);
    try {
      const res = await authFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: draft.name.trim(),
          slug: draft.slug.trim() || slugifyClient(draft.name),
          category: draft.category.trim() || 'Home & Personal Care',
          short_description: draft.short_description.trim(),
          long_description: draft.long_description.trimEnd(),
          features: cleanFeatures,
          price: Number(draft.price),
          mrp: Number(draft.mrp),
          stock: Number(draft.stock),
          rating: Number(draft.rating) || 4.7,
          tags: draft.tags,
          country_of_origin: draft.country_of_origin.trim(),
          manufacturer: draft.manufacturer.trim(),
          is_active: Boolean(draft.is_active),
          display_options: draft.display_options,
          mirrorImages: Boolean(draft.mirrorImages),
          images: draft.images,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; product?: Product; error?: string };
      if (!res.ok || !data.product) {
        setSaveError(data.error || 'Could not save product to store.');
        return;
      }
      onImported(data.product);
    } catch {
      setSaveError('Network error while saving product.');
    } finally {
      setSaving(false);
    }
  };

  const discountPct =
    draft && draft.mrp > draft.price && draft.mrp > 0
      ? Math.round(((draft.mrp - draft.price) / draft.mrp) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#182226]/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 my-6 max-h-[92vh] overflow-y-auto shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#182226]/10 pb-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#182226]">
              {initialMode === 'manual' && !draft?.platform
                ? 'Add New Product to Gharzy'
                : 'Import Product from Amazon, Flipkart or Meesho'}
            </h3>
            <p className="text-xs text-[#5A676B] mt-0.5">
              Fetch details automatically from a marketplace product URL, customize pricing and origin info, and publish straight to your store.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#5A676B] hover:text-[#182226] hover:bg-[#F3EFEA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Marketplace Link Fetcher */}
        <div className="bg-[#FAF8F5] rounded-xl border border-[#182226]/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#182226] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#0F4C5C]" />
              Paste Product Link
              {scrapingDogConfigured === true && (
                <span className="ml-1 px-2 py-0.5 rounded bg-[#0F4C5C]/10 text-[#0F4C5C] text-[10px] font-semibold">
                  ScrapingDog Ready
                </span>
              )}
              {scrapingDogConfigured === false && (
                <span className="ml-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                  Set SCRAPINGDOG_API_KEY in Secrets
                </span>
              )}
            </span>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              {(['amazon', 'flipkart', 'meesho'] as const).map((plat) => {
                const isSelected = detectedPlatform === plat || draft?.platform === plat;
                const label =
                  plat === 'amazon' ? 'Amazon.in' : plat === 'flipkart' ? 'Flipkart' : 'Meesho';
                return (
                  <span
                    key={plat}
                    className={`px-2 py-0.5 rounded border transition-colors ${
                      isSelected
                        ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                        : 'bg-white text-[#5A676B] border-[#182226]/10'
                    }`}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://www.amazon.in/... or https://www.flipkart.com/... or https://www.meesho.com/..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-white focus:outline-none focus:border-[#0F4C5C]"
            />
            <button
              type="button"
              disabled={fetching}
              onClick={() => void handleFetchFromMarketplace(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {fetching ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Fetching...
                </>
              ) : (
                <>
                  <DownloadCloud className="w-3.5 h-3.5" />
                  Fetch Details
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowHtmlPaste((v) => !v)}
              className="inline-flex items-center gap-1 text-[#0F4C5C] font-medium hover:underline cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              {showHtmlPaste
                ? 'Hide HTML source paste'
                : 'Blocked by CAPTCHA? Paste page HTML source'}
            </button>

            {!draft && (
              <button
                type="button"
                onClick={() => setDraft({ ...EMPTY_DRAFT })}
                className="text-[#5A676B] hover:text-[#182226] font-medium underline cursor-pointer"
              >
                Or fill details manually
              </button>
            )}
          </div>

          {showHtmlPaste && (
            <div className="pt-2 border-t border-[#182226]/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#5A676B]">
                  Open the Amazon/Flipkart/Meesho product tab, press Ctrl+U (View Source), copy all HTML, and paste below:
                </p>
                <select
                  value={htmlPlatform}
                  onChange={(e) => setHtmlPlatform(e.target.value as 'auto' | MarketplacePlatform)}
                  className="px-2.5 py-1 text-xs rounded border border-[#182226]/15 bg-white"
                >
                  <option value="auto">Auto-detect site</option>
                  <option value="amazon">Amazon</option>
                  <option value="flipkart">Flipkart</option>
                  <option value="meesho">Meesho</option>
                </select>
              </div>
              <textarea
                rows={4}
                value={pastedHtml}
                onChange={(e) => setPastedHtml(e.target.value)}
                placeholder="Paste <!doctype html>..."
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#182226]/15 bg-white"
              />
              <button
                type="button"
                disabled={fetching}
                onClick={() => void handleFetchFromMarketplace(true)}
                className="px-4 py-2 rounded-lg bg-[#182226] text-white text-xs font-semibold hover:bg-[#2c3a40] cursor-pointer"
              >
                {fetching ? 'Extracting...' : 'Extract Product from Pasted HTML'}
              </button>
            </div>
          )}

          {fetchFeedback && (
            <div
              className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
                fetchFeedback.type === 'success'
                  ? 'bg-[#0F4C5C]/8 border-[#0F4C5C]/25 text-[#0F4C5C]'
                  : fetchFeedback.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-[#E86A50]/10 border-[#E86A50]/30 text-[#B64028]'
              }`}
            >
              {fetchFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{fetchFeedback.text}</span>
            </div>
          )}
        </div>

        {/* Step 2: Review & Publish Form */}
        {draft && (
          <form onSubmit={handleSubmitProduct} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Product Name
                </label>
                <input
                  required
                  value={draft.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setDraft({
                      ...draft,
                      name: nextName,
                      slug: slugEditedManually ? draft.slug : slugifyClient(nextName),
                    });
                  }}
                  placeholder="e.g. Electric Lint Remover"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Store URL Slug
                </label>
                <input
                  required
                  value={draft.slug}
                  onChange={(e) => {
                    setSlugEditedManually(true);
                    setDraft({ ...draft, slug: slugifyClient(e.target.value) });
                  }}
                  placeholder="electric-lint-remover"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Selling Price (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={draft.price}
                  onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Printed MRP (₹) {discountPct > 0 ? `(${discountPct}% off)` : ''}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={draft.mrp}
                  onChange={(e) => setDraft({ ...draft, mrp: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Stock</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={draft.stock}
                  onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Category</label>
                <input
                  list="gharzy-category-list"
                  required
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
                <datalist id="gharzy-category-list">
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">
                Short Summary (shown on product cards)
              </label>
              <input
                required
                maxLength={300}
                value={draft.short_description}
                onChange={(e) => setDraft({ ...draft, short_description: e.target.value })}
                placeholder="1–2 crisp lines describing the product..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[#5A676B]">
                  Full Product Description (line breaks & Tab indents preserved)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const lines = draft.long_description
                      .split('\n')
                      .map((line) => (line.trim() ? `    ${line.replace(/^\s+/, '')}` : line));
                    setDraft({ ...draft, long_description: lines.join('\n') });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                >
                  <IndentIncrease className="w-3 h-3" />
                  Indent Lines
                </button>
              </div>
              <textarea
                required
                rows={3}
                maxLength={2500}
                value={draft.long_description}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const nextVal = `${draft.long_description.slice(0, start)}    ${draft.long_description.slice(end)}`;
                    setDraft({ ...draft, long_description: nextVal });
                    window.requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 4;
                    });
                  }
                }}
                onChange={(e) => setDraft({ ...draft, long_description: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              />
            </div>

            {/* Bullet Features with Per-Bullet Indent */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#182226]">
                  Key Highlights ({draft.features.length})
                </label>
                {draft.features.length < 12 && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, features: [...draft.features, ''] })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Bullet
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {draft.features.map((feat, idx) => {
                  const isIndented = /^(\s{2,}|\t|↳\s*)/.test(feat);
                  const cleanText = feat.replace(/^(\s+|↳\s*)/, '');
                  return (
                    <div key={idx} className={`flex items-center gap-2 ${isIndented ? 'pl-5' : ''}`}>
                      <button
                        type="button"
                        title={isIndented ? 'Outdent highlight' : 'Indent as sub-point'}
                        onClick={() => {
                          const next = [...draft.features];
                          next[idx] = isIndented ? cleanText : `  ${cleanText}`;
                          setDraft({ ...draft, features: next });
                        }}
                        className={`p-1.5 rounded border text-xs cursor-pointer shrink-0 ${
                          isIndented
                            ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                            : 'bg-[#FAF8F5] text-[#5A676B] border-[#182226]/15 hover:text-[#0F4C5C]'
                        }`}
                      >
                        {isIndented ? (
                          <IndentDecrease className="w-3.5 h-3.5" />
                        ) : (
                          <IndentIncrease className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <input
                        value={cleanText}
                        onChange={(e) => {
                          const next = [...draft.features];
                          next[idx] = isIndented ? `  ${e.target.value}` : e.target.value;
                          setDraft({ ...draft, features: next });
                        }}
                        placeholder={isIndented ? 'Indented sub-detail...' : `Feature ${idx + 1}`}
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                      {draft.features.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              features: draft.features.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 text-[#5A676B] hover:text-[#E86A50] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Indentation & Image Frame Settings */}
            <div className="bg-[#FAF8F5] rounded-xl border border-[#182226]/10 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                  Description Indent
                </label>
                <select
                  value={draft.display_options.description_indent}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      display_options: {
                        ...draft.display_options,
                        description_indent: e.target.value as ProductDisplayOptions['description_indent'],
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                >
                  <option value="none">Standard (No Indent)</option>
                  <option value="first-line">First-Line Indent</option>
                  <option value="block">Block Indented</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                  Highlights Indent
                </label>
                <select
                  value={draft.display_options.highlights_indent}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      display_options: {
                        ...draft.display_options,
                        highlights_indent: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                >
                  <option value={0}>Flush Left (0)</option>
                  <option value={1}>Medium Indent (1)</option>
                  <option value={2}>Deep Indent (2)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                  Image Inset Padding
                </label>
                <select
                  value={draft.display_options.image_padding}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      display_options: {
                        ...draft.display_options,
                        image_padding: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                >
                  <option value={0}>None (Edge-to-Edge)</option>
                  <option value={1}>Compact Inset (8px)</option>
                  <option value={2}>Standard Inset (16px)</option>
                  <option value={3}>Wide Inset (24px)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Country of Origin
                </label>
                <input
                  required
                  value={draft.country_of_origin}
                  onChange={(e) => setDraft({ ...draft, country_of_origin: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Brand / Manufacturer / Packer
                </label>
                <input
                  required
                  value={draft.manufacturer}
                  onChange={(e) => setDraft({ ...draft, manufacturer: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
            </div>

            {/* Product Images */}
            <div className="space-y-2.5 border-t border-[#182226]/10 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#182226]">
                  Product Images ({draft.images.length}/6)
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3EFEA] text-xs font-semibold text-[#0F4C5C] cursor-pointer hover:bg-[#e7e0d7]">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadImage(f);
                    }}
                  />
                </label>
              </div>

              {draft.images.length > 0 && (
                <div className="space-y-2">
                  {draft.images.map((img, idx) => (
                    <div key={`${img.url}-${idx}`} className="flex items-center gap-2">
                      <div className="w-14 h-14 rounded overflow-hidden border border-[#182226]/10 shrink-0 bg-[#FAF8F5]">
                        <ProductImageFrame src={img.url} alt={img.alt_text} />
                      </div>
                      <input
                        value={img.url}
                        onChange={(e) => {
                          const next = [...draft.images];
                          next[idx] = { ...next[idx], url: e.target.value };
                          setDraft({ ...draft, images: next });
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs rounded border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                      {idx > 0 && (
                        <button
                          type="button"
                          title="Set as primary image"
                          onClick={() => {
                            const next = [...draft.images];
                            const [picked] = next.splice(idx, 1);
                            next.unshift(picked);
                            setDraft({ ...draft, images: next });
                          }}
                          className="p-1.5 text-[#5A676B] hover:text-[#0F4C5C] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            images: draft.images.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-[#5A676B] hover:text-[#E86A50] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {draft.images.length < 6 && (
                <div className="flex gap-2">
                  <input
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="Add image URL (https://...)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    className="px-3 py-1.5 rounded-lg border border-[#182226]/15 text-xs font-semibold hover:bg-[#F3EFEA] cursor-pointer"
                  >
                    Add Image URL
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs">
                <span className="text-[#0F4C5C] font-medium">
                  Photos are stored locally in your store directory & database (no external marketplace links).
                </span>

                <label className="flex items-center gap-2 font-medium cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
                  />
                  Active & Visible in Storefront
                </label>
              </div>
            </div>

            {saveError && (
              <div className="p-3 rounded-lg bg-[#E86A50]/10 border border-[#E86A50]/30 text-xs text-[#B64028]">
                {saveError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#182226]/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-[#182226]/15 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Adding to Store...
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    Add Product to Store
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
