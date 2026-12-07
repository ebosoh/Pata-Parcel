import { useMemo, useState } from 'react';
import { Layers, Check, Loader2, Search, Store } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import {
  SELLER_CATEGORIES,
  normalizeSellerCategory,
  type SellerCategoryMeta,
} from '@/lib/sellerCategories';
import { getSellerDisplayName, type SellerProfileItem } from '@/lib/sellerDirectory';
import type { SellerCategory } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

export function SellerCategoryBadge({ category }: { category?: unknown }) {
  const cat = normalizeSellerCategory(category);
  if (cat === 2) {
    return (
      <Badge className="bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-300/60 dark:border-purple-700/60 text-[10px] py-0 px-1.5 font-semibold">
        Category 2 · Self-Dispatch + Pickup Point
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-300/60 dark:border-blue-700/60 text-[10px] py-0 px-1.5 font-medium">
      Category 1 · All to Pata-Parcel
    </Badge>
  );
}

interface AdminSellerCategoryCardProps {
  seller: SellerProfileItem;
  onUpdated: (updated: SellerProfileItem) => void;
}

export function AdminSellerCategoryCard({ seller, onUpdated }: AdminSellerCategoryCardProps) {
  const [savingCategory, setSavingCategory] = useState<SellerCategory | null>(null);
  const currentCategory = normalizeSellerCategory(seller.seller_category);

  const handleSelectCategory = async (target: SellerCategoryMeta) => {
    if (target.id === currentCategory || savingCategory !== null) return;
    setSavingCategory(target.id);
    try {
      const { error } = await supabase.rpc('admin_set_seller_category', {
        _seller_id: seller.id,
        _category: target.id,
      });
      if (error) throw error;

      const updated: SellerProfileItem = {
        ...seller,
        seller_category: target.id,
      };
      onUpdated(updated);
      toast.success(
        `${getSellerDisplayName(seller)} assigned to ${target.name}`,
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update seller category.');
    } finally {
      setSavingCategory(null);
    }
  };

  return (
    <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-4 w-4 text-primary shrink-0" />
          <h3 className="text-xs font-bold text-foreground">Seller Dispatch Category</h3>
        </div>
        <SellerCategoryBadge category={currentCategory} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {SELLER_CATEGORIES.map((cat) => {
          const isSelected = currentCategory === cat.id;
          const isBusy = savingCategory === cat.id;

          return (
            <button
              key={cat.id}
              type="button"
              disabled={savingCategory !== null}
              onClick={() => void handleSelectCategory(cat)}
              className={`text-left rounded-lg border p-2.5 transition-all cursor-pointer ${
                isSelected
                  ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                  : 'border-border/80 bg-muted/20 hover:bg-muted/50'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-foreground">{cat.name}</span>
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                ) : isSelected ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                    <Check className="h-2.5 w-2.5" /> Active
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-primary">Assign</span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {cat.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface AdminSellerCategoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sellers: SellerProfileItem[];
  onUpdated: (updated: SellerProfileItem) => void;
}

export function AdminSellerCategoriesDialog({
  open,
  onOpenChange,
  sellers,
  onUpdated,
}: AdminSellerCategoriesDialogProps) {
  const [search, setSearch] = useState('');
  const [tabFilter, setTabFilter] = useState<'all' | '1' | '2'>('all');
  const [busySellerId, setBusySellerId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let cat1 = 0;
    let cat2 = 0;
    sellers.forEach((s) => {
      if (normalizeSellerCategory(s.seller_category) === 2) cat2 += 1;
      else cat1 += 1;
    });
    return { cat1, cat2 };
  }, [sellers]);

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sellers.filter((s) => {
      const cat = normalizeSellerCategory(s.seller_category);
      if (tabFilter === '1' && cat !== 1) return false;
      if (tabFilter === '2' && cat !== 2) return false;
      if (!q) return true;
      return (
        (s.business_name || '').toLowerCase().includes(q) ||
        (s.owner_name || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [sellers, search, tabFilter]);

  const handleAssignCategory = async (seller: SellerProfileItem, nextCat: SellerCategory) => {
    if (normalizeSellerCategory(seller.seller_category) === nextCat || busySellerId) return;
    setBusySellerId(seller.id);
    try {
      const { error } = await supabase.rpc('admin_set_seller_category', {
        _seller_id: seller.id,
        _category: nextCat,
      });
      if (error) throw error;

      onUpdated({ ...seller, seller_category: nextCat });
      toast.success(`${getSellerDisplayName(seller)} moved to Category ${nextCat}`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update seller category.');
    } finally {
      setBusySellerId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary shrink-0" />
            Manage Seller Dispatch Categories
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Assign sellers to Category 1 (all parcels via Pata-Parcel) or Category 2 (Pickup Point via Pata-Parcel, Self-Dispatch for SACCOs).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 pt-1">
          {/* Category Explanation Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-blue-800 dark:text-blue-300">Category 1</span>
                <Badge variant="secondary" className="text-[10px]">{counts.cat1} sellers</Badge>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Seller dispatches all parcels to Pata-Parcel.
              </p>
            </div>

            <div className="rounded-lg border border-purple-200 dark:border-purple-800/60 bg-purple-50/50 dark:bg-purple-950/20 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-purple-800 dark:text-purple-300">Category 2</span>
                <Badge variant="secondary" className="text-[10px]">{counts.cat2} sellers</Badge>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Pickup Point parcels go to Pata-Parcel; all other SACCOs go to Self Dispatch (marked Sent directly, no receipt upload needed).
              </p>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search seller shop, owner name, or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 self-start">
              {(
                [
                  { id: 'all', label: `All (${sellers.length})` },
                  { id: '1', label: `Cat 1 (${counts.cat1})` },
                  { id: '2', label: `Cat 2 (${counts.cat2})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTabFilter(t.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    tabFilter === t.id
                      ? 'bg-background text-primary shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sellers Assignment List */}
          <div className="rounded-xl border border-border divide-y divide-border max-h-[46vh] overflow-y-auto">
            {filteredSellers.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                <Store className="h-6 w-6 mx-auto mb-1.5 opacity-50" />
                No matching sellers found.
              </div>
            ) : (
              filteredSellers.map((seller) => {
                const cat = normalizeSellerCategory(seller.seller_category);
                const isBusy = busySellerId === seller.id;

                return (
                  <div
                    key={seller.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 hover:bg-muted/30 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-foreground truncate">
                        {seller.business_name || seller.owner_name || 'Unnamed Seller'}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {seller.business_name && seller.owner_name ? `${seller.owner_name} · ` : ''}
                        {seller.phone}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={cat === 1 ? 'default' : 'ghost'}
                        disabled={isBusy}
                        onClick={() => void handleAssignCategory(seller, 1)}
                        className="h-7 px-2.5 text-[11px] font-semibold"
                      >
                        {isBusy && cat !== 1 ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                        Category 1
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={cat === 2 ? 'default' : 'ghost'}
                        disabled={isBusy}
                        onClick={() => void handleAssignCategory(seller, 2)}
                        className={`h-7 px-2.5 text-[11px] font-semibold ${
                          cat === 2 ? 'bg-purple-600 text-white hover:bg-purple-700' : ''
                        }`}
                      >
                        {isBusy && cat !== 2 ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                        Category 2
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
