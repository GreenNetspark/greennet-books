"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Package, Ruler, Power } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/formatters";

interface UnitDto {
  id: string;
  name: string;
  abbreviation: string;
  category: string;
  precision: number;
  isSystem: boolean;
}

interface ProductDto {
  id: string;
  name: string;
  localName: string | null;
  sku: string | null;
  type: string;
  hsnSacCode: string | null;
  gstRate: number;
  defaultUnitId: string;
  unit: { id: string; name: string; abbreviation: string; category: string };
  purchasePrice: number | null;
  sellingPrice: number | null;
  trackInventory: boolean;
  status: "ACTIVE" | "INACTIVE";
}

const PRODUCT_TYPES = [
  { value: "GOODS", label: "Goods" },
  { value: "SERVICE", label: "Service" },
  { value: "RAW_MATERIAL", label: "Raw Material" },
  { value: "FINISHED_GOODS", label: "Finished Goods" },
  { value: "SEMI_FINISHED", label: "Semi-Finished" },
  { value: "CONSUMABLE", label: "Consumable" },
  { value: "ASSET", label: "Asset" },
] as const;

const UNIT_CATEGORIES = ["WEIGHT", "QUANTITY", "LENGTH", "VOLUME", "TIME", "AREA"] as const;

export default function InventoryItemsPage() {
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [units, setUnits] = useState<UnitDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");

  // Create Item Dialog
  const [isItemOpen, setIsItemOpen] = useState(false);
  const [isSubmittingItem, setIsSubmittingItem] = useState(false);
  const [name, setName] = useState("");
  const [localName, setLocalName] = useState("");
  const [sku, setSku] = useState("");
  const [type, setType] = useState<string>("GOODS");
  const [hsnSacCode, setHsnSacCode] = useState("");
  const [gstRate, setGstRate] = useState("0");
  const [defaultUnitId, setDefaultUnitId] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [trackInventory, setTrackInventory] = useState(true);

  // Create Custom Unit Dialog
  const [isUnitOpen, setIsUnitOpen] = useState(false);
  const [isSubmittingUnit, setIsSubmittingUnit] = useState(false);
  const [unitName, setUnitName] = useState("");
  const [unitAbbr, setUnitAbbr] = useState("");
  const [unitCategory, setUnitCategory] = useState<string>("WEIGHT");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("query", query.trim());
      if (typeFilter !== "ALL") params.set("type", typeFilter);

      const [pRes, uRes] = await Promise.all([
        fetch(`/api/products?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/units", { cache: "no-store" }),
      ]);
      const [pJson, uJson] = await Promise.all([pRes.json(), uRes.json()]);
      if (!pRes.ok) throw new Error(pJson?.error?.message || "Failed to load items.");
      if (!uRes.ok) throw new Error(uJson?.error?.message || "Failed to load units.");

      setProducts(pJson.data ?? []);
      const fetchedUnits: UnitDto[] = uJson.data ?? [];
      setUnits(fetchedUnits);
      setDefaultUnitId((prev) => prev || fetchedUnits[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load items.");
    } finally {
      setIsLoading(false);
    }
  }, [query, typeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defaultUnitId) {
      toast.error("Please select a unit of measurement.");
      return;
    }

    setIsSubmittingItem(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          localName: localName.trim() || null,
          sku: sku.trim() || null,
          type,
          hsnSacCode: hsnSacCode.trim() || null,
          gstRate: Number(gstRate) || 0,
          defaultUnitId,
          purchasePrice: purchasePrice ? Number(purchasePrice) : null,
          sellingPrice: sellingPrice ? Number(sellingPrice) : null,
          trackInventory: type === "SERVICE" ? false : trackInventory,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to create item.");
        return;
      }

      toast.success(`Item "${json.data.name}" created.`);
      setIsItemOpen(false);
      setName("");
      setLocalName("");
      setSku("");
      setHsnSacCode("");
      setGstRate("0");
      setPurchasePrice("");
      setSellingPrice("");
      loadData();
    } catch {
      toast.error("Unable to create item right now.");
    } finally {
      setIsSubmittingItem(false);
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingUnit(true);
    try {
      const res = await fetch("/api/units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: unitName.trim(),
          abbreviation: unitAbbr.trim(),
          category: unitCategory,
          precision: 2,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to create unit.");
        return;
      }
      toast.success(`Unit "${json.data.name} (${json.data.abbreviation})" added.`);
      setIsUnitOpen(false);
      setUnitName("");
      setUnitAbbr("");
      setDefaultUnitId(json.data.id);
      loadData();
    } catch {
      toast.error("Unable to create unit.");
    } finally {
      setIsSubmittingUnit(false);
    }
  };

  const handleToggleStatus = async (item: ProductDto) => {
    const nextStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const res = await fetch(`/api/products/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        toast.error("Failed to update item status.");
        return;
      }
      toast.success(`Item "${item.name}" marked as ${nextStatus}.`);
      loadData();
    } catch {
      toast.error("Unable to update item status.");
    }
  };

  const selectedUnit = units.find((u) => u.id === defaultUnitId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Items & Units"
        description="Goods, agricultural commodities, raw materials, and services with configurable units of measurement."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsUnitOpen(true)}
              className="h-9 gap-1.5 text-[13px] rounded"
            >
              <Ruler className="size-4 text-muted-foreground" />
              <span>New Unit</span>
            </Button>
            <Button
              size="sm"
              onClick={() => setIsItemOpen(true)}
              className="h-9 gap-1.5 text-[13px] rounded"
            >
              <Plus className="size-4" />
              <span>New Item</span>
            </Button>
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search item name, local name, SKU, HSN..."
            className="w-full sm:w-80"
          />
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v || "ALL")}>
            <SelectTrigger className="w-44 h-9 text-[13px] rounded">
              <SelectValue>
                {typeFilter === "ALL"
                  ? "All Item Types"
                  : PRODUCT_TYPES.find((t) => t.value === typeFilter)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Item Types</SelectItem>
              {PRODUCT_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <span className="text-xs text-muted-foreground">
          {units.length} units available
        </span>
      </div>

      {error ? (
        <ErrorState title="Unable to load items" message={error} onRetry={loadData} />
      ) : isLoading ? (
        <LoadingState rows={6} />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No items found"
          description="Add goods, vegetables, fabrics, or services to use them in invoices, bills, and industry workflows."
          action={
            <Button size="sm" onClick={() => setIsItemOpen(true)} className="h-8 text-xs">
              <Plus className="size-3.5 mr-1" /> New Item
            </Button>
          }
        />
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Item Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>HSN / SAC</TableHead>
                <TableHead className="text-right">GST %</TableHead>
                <TableHead className="text-right">Purchase Rate</TableHead>
                <TableHead className="text-right">Selling Rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="font-medium text-[13.5px] text-foreground">{item.name}</div>
                    <div className="text-[11.5px] text-muted-foreground">
                      {[item.localName, item.sku].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[11px]">
                      {item.type.replace(/_/g, " ")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs font-medium">
                    {item.unit.name} ({item.unit.abbreviation})
                  </TableCell>
                  <TableCell className="font-mono text-xs">{item.hsnSacCode || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums text-xs">{item.gstRate}%</TableCell>
                  <TableCell className="text-right tabular-nums text-[13px]">
                    {item.purchasePrice !== null ? formatCurrency(item.purchasePrice) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] font-medium">
                    {item.sellingPrice !== null ? formatCurrency(item.sellingPrice) : "—"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={item.status === "ACTIVE" ? "active" : "inactive"} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleToggleStatus(item)}
                      className="gap-1"
                    >
                      <Power className="size-3" />
                      {item.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Item Dialog */}
      <Dialog open={isItemOpen} onOpenChange={setIsItemOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New Product / Item</DialogTitle>
            <DialogDescription>
              Add an item with its default unit of measurement and tax classification.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateItem} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-name">Item Name *</Label>
                <Input
                  id="p-name"
                  placeholder="e.g. Tomato (Nati)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-local">Local Name (Optional)</Label>
                <Input
                  id="p-local"
                  placeholder="e.g. ಟೊಮೆಟೊ / टमाटर"
                  value={localName}
                  onChange={(e) => setLocalName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-type">Item Type *</Label>
                <Select value={type} onValueChange={(v) => setType(v || "GOODS")}>
                  <SelectTrigger id="p-type" className="h-9">
                    <SelectValue>
                      {PRODUCT_TYPES.find((t) => t.value === type)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PRODUCT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-unit">Default Unit *</Label>
                <Select value={defaultUnitId} onValueChange={(v) => setDefaultUnitId(v || "")}>
                  <SelectTrigger id="p-unit" className="h-9">
                    <SelectValue placeholder="Select unit">
                      {selectedUnit
                        ? `${selectedUnit.name} (${selectedUnit.abbreviation})`
                        : "Select unit"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} ({u.abbreviation}) · {u.category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-sku">SKU / Code</Label>
                <Input
                  id="p-sku"
                  placeholder="VEG-TOM-01"
                  className="font-mono uppercase"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-hsn">HSN / SAC Code</Label>
                <Input
                  id="p-hsn"
                  placeholder="0702"
                  className="font-mono"
                  value={hsnSacCode}
                  onChange={(e) => setHsnSacCode(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-purchase">Default Purchase Rate (₹)</Label>
                <Input
                  id="p-purchase"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-selling">Default Selling Rate (₹)</Label>
                <Input
                  id="p-selling"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-gst">GST Rate (%)</Label>
                <Input
                  id="p-gst"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                />
              </div>

              <div className="flex items-center gap-2 pt-6">
                <Checkbox
                  id="p-track"
                  checked={type === "SERVICE" ? false : trackInventory}
                  disabled={type === "SERVICE"}
                  onCheckedChange={(checked) => setTrackInventory(Boolean(checked))}
                />
                <Label htmlFor="p-track" className="text-xs cursor-pointer">
                  Track inventory stock movements
                </Label>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsItemOpen(false)}
                disabled={isSubmittingItem}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmittingItem}>
                Create Item
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Custom Unit Dialog */}
      <Dialog open={isUnitOpen} onOpenChange={setIsUnitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Custom Unit</DialogTitle>
            <DialogDescription>
              Add an organization-specific measurement unit (e.g., Bag, Bale, Tray).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateUnit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="u-name">Unit Name *</Label>
              <Input
                id="u-name"
                placeholder="e.g. Sack (50 kg)"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="u-abbr">Abbreviation *</Label>
                <Input
                  id="u-abbr"
                  placeholder="e.g. sack"
                  value={unitAbbr}
                  onChange={(e) => setUnitAbbr(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-cat">Category *</Label>
                <Select value={unitCategory} onValueChange={(v) => setUnitCategory(v || "WEIGHT")}>
                  <SelectTrigger id="u-cat" className="h-9">
                    <SelectValue>{unitCategory}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {UNIT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsUnitOpen(false)}
                disabled={isSubmittingUnit}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmittingUnit}>
                Create Unit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
