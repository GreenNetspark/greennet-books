"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, ArrowLeftRight, Boxes } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchInput } from "@/components/shared/SearchInput";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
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

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

interface ProductOption {
  id: string;
  name: string;
  trackInventory: boolean;
  purchasePrice: number | null;
  unit: { id: string; abbreviation: string };
}

interface BalanceRow {
  id: string;
  warehouse: WarehouseOption;
  product: {
    id: string;
    name: string;
    localName: string | null;
    sku: string | null;
    unit: { abbreviation: string };
  };
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  averageCost: number;
  stockValue: number;
}

interface MovementRow {
  id: string;
  movementDate: string;
  movementType: string;
  quantityDelta: number;
  unitCost: number;
  totalValue: number;
  balanceAfter: number;
  batchNumber: string | null;
  sourceType: string;
  notes: string | null;
  warehouse: WarehouseOption;
  product: { id: string; name: string };
  unit: { abbreviation: string };
}

const ADJUSTMENT_TYPES = [
  { value: "OPENING", label: "Opening Stock (+)" },
  { value: "ADJUSTMENT_IN", label: "Stock Increase (+)" },
  { value: "ADJUSTMENT_OUT", label: "Stock Decrease (-)" },
  { value: "WASTAGE", label: "Wastage / Weight Loss (-)" },
  { value: "DAMAGE", label: "Damaged / Rejected (-)" },
] as const;

export default function StockMovementsPage() {
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("ALL");

  // Adjustment Dialog
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [isSubmittingAdj, setIsSubmittingAdj] = useState(false);
  const [adjWarehouseId, setAdjWarehouseId] = useState("");
  const [adjProductId, setAdjProductId] = useState("");
  const [adjType, setAdjType] = useState<string>("OPENING");
  const [adjQty, setAdjQty] = useState("");
  const [adjUnitCost, setAdjUnitCost] = useState("");
  const [adjDate, setAdjDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [adjBatch, setAdjBatch] = useState("");
  const [adjNotes, setAdjNotes] = useState("");

  // Transfer Dialog
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);
  const [fromWhId, setFromWhId] = useState("");
  const [toWhId, setToWhId] = useState("");
  const [trProductId, setTrProductId] = useState("");
  const [trQty, setTrQty] = useState("");
  const [trDate, setTrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trNotes, setTrNotes] = useState("");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const balParams = new URLSearchParams();
      if (warehouseFilter !== "ALL") balParams.set("warehouseId", warehouseFilter);
      if (query.trim()) balParams.set("query", query.trim());

      const movParams = new URLSearchParams();
      if (warehouseFilter !== "ALL") movParams.set("warehouseId", warehouseFilter);

      const [bRes, mRes, wRes, pRes] = await Promise.all([
        fetch(`/api/inventory/balances?${balParams.toString()}`, { cache: "no-store" }),
        fetch(`/api/inventory/movements?${movParams.toString()}`, { cache: "no-store" }),
        fetch("/api/inventory/warehouses", { cache: "no-store" }),
        fetch("/api/products", { cache: "no-store" }),
      ]);

      const [bJson, mJson, wJson, pJson] = await Promise.all([
        bRes.json(),
        mRes.json(),
        wRes.json(),
        pRes.json(),
      ]);

      if (!bRes.ok) throw new Error(bJson?.error?.message || "Failed to load balances.");
      if (!mRes.ok) throw new Error(mJson?.error?.message || "Failed to load movements.");

      setBalances(bJson.data ?? []);
      setMovements(mJson.data ?? []);
      const whList: WarehouseOption[] = wJson.data ?? [];
      const prodList: ProductOption[] = (pJson.data ?? []).filter(
        (p: ProductOption) => p.trackInventory
      );
      setWarehouses(whList);
      setProducts(prodList);

      if (!adjWarehouseId && whList[0]) setAdjWarehouseId(whList[0].id);
      if (!fromWhId && whList[0]) setFromWhId(whList[0].id);
      if (!toWhId && whList[1]) setToWhId(whList[1].id);
      if (!adjProductId && prodList[0]) setAdjProductId(prodList[0].id);
      if (!trProductId && prodList[0]) setTrProductId(prodList[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inventory.");
    } finally {
      setIsLoading(false);
    }
  }, [warehouseFilter, query, adjWarehouseId, fromWhId, toWhId, adjProductId, trProductId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRecordAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingAdj(true);
    try {
      const res = await fetch("/api/inventory/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          warehouseId: adjWarehouseId,
          productId: adjProductId,
          movementType: adjType,
          quantity: Number(adjQty),
          unitCost: adjUnitCost ? Number(adjUnitCost) : 0,
          movementDate: adjDate,
          batchNumber: adjBatch.trim() || null,
          notes: adjNotes.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to record stock movement.");
        return;
      }

      toast.success("Stock movement recorded.");
      setIsAdjustOpen(false);
      setAdjQty("");
      setAdjUnitCost("");
      setAdjBatch("");
      setAdjNotes("");
      loadData();
    } catch {
      toast.error("Unable to record stock movement.");
    } finally {
      setIsSubmittingAdj(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingTransfer(true);
    try {
      const res = await fetch("/api/inventory/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromWarehouseId: fromWhId,
          toWarehouseId: toWhId,
          productId: trProductId,
          quantity: Number(trQty),
          movementDate: trDate,
          notes: trNotes.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to transfer stock.");
        return;
      }

      toast.success("Stock transferred between warehouses.");
      setIsTransferOpen(false);
      setTrQty("");
      setTrNotes("");
      loadData();
    } catch {
      toast.error("Unable to transfer stock.");
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  const selectedAdjProduct = products.find((p) => p.id === adjProductId);
  const selectedAdjWh = warehouses.find((w) => w.id === adjWarehouseId);
  const selectedTrProduct = products.find((p) => p.id === trProductId);
  const selectedFromWh = warehouses.find((w) => w.id === fromWhId);
  const selectedToWh = warehouses.find((w) => w.id === toWhId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory Stock & Movements"
        description="Real-time stock on hand, weighted average valuation, adjustments, wastage, and transfers."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsTransferOpen(true)}
              disabled={warehouses.length < 2 || products.length === 0}
              className="h-9 gap-1.5 text-[13px] rounded"
            >
              <ArrowLeftRight className="size-4 text-muted-foreground" />
              <span>Transfer Stock</span>
            </Button>
            <Button
              size="sm"
              onClick={() => setIsAdjustOpen(true)}
              disabled={products.length === 0}
              className="h-9 gap-1.5 text-[13px] rounded"
            >
              <Plus className="size-4" />
              <span>Adjust / Opening Stock</span>
            </Button>
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-card border border-border rounded p-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search item name or SKU..."
          className="w-full sm:w-72"
        />
        <Select value={warehouseFilter} onValueChange={(v) => setWarehouseFilter(v || "ALL")}>
          <SelectTrigger className="w-52 h-9 text-[13px] rounded">
            <SelectValue>
              {warehouseFilter === "ALL"
                ? "All Warehouses"
                : warehouses.find((w) => w.id === warehouseFilter)?.name}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Warehouses</SelectItem>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name} ({w.code})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <ErrorState title="Unable to load inventory" message={error} onRetry={loadData} />
      ) : isLoading ? (
        <LoadingState rows={6} />
      ) : (
        <Tabs defaultValue="balances" className="space-y-3">
          <TabsList>
            <TabsTrigger value="balances">Stock On Hand ({balances.length})</TabsTrigger>
            <TabsTrigger value="movements">Movement Ledger ({movements.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="balances">
            {balances.length === 0 ? (
              <div className="border border-border rounded bg-card p-10 text-center space-y-2">
                <Boxes className="size-8 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-medium">No stock balances yet</p>
                <p className="text-xs text-muted-foreground">
                  {products.length === 0
                    ? "Create an inventory-tracked item under Items first, then record opening stock."
                    : "Click Adjust / Opening Stock to add opening quantities."}
                </p>
              </div>
            ) : (
              <div className="border border-border rounded bg-card overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead>Item</TableHead>
                      <TableHead>Warehouse</TableHead>
                      <TableHead className="text-right">On Hand</TableHead>
                      <TableHead className="text-right">Available</TableHead>
                      <TableHead className="text-right">Avg. Unit Cost</TableHead>
                      <TableHead className="text-right">Stock Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {balances.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>
                          <div className="font-medium text-[13.5px]">{b.product.name}</div>
                          {b.product.localName && (
                            <div className="text-[11px] text-muted-foreground">
                              {b.product.localName}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {b.warehouse.name} ({b.warehouse.code})
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-[13px] font-medium">
                          {b.quantityOnHand} {b.product.unit.abbreviation}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-[13px]">
                          {b.quantityAvailable} {b.product.unit.abbreviation}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-[13px]">
                          {formatCurrency(b.averageCost)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-[13px] font-semibold">
                          {formatCurrency(b.stockValue)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          <TabsContent value="movements">
            {movements.length === 0 ? (
              <div className="border border-border rounded bg-card p-10 text-center space-y-1">
                <p className="text-sm font-medium">No stock movements recorded yet</p>
              </div>
            ) : (
              <div className="border border-border rounded bg-card overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead>Warehouse</TableHead>
                      <TableHead className="text-right">Qty Change</TableHead>
                      <TableHead className="text-right">Unit Cost</TableHead>
                      <TableHead className="text-right">Balance After</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="text-xs">{m.movementDate}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[11px]">
                            {m.movementType.replace(/_/g, " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-[13px] font-medium">{m.product.name}</TableCell>
                        <TableCell className="text-xs">{m.warehouse.code}</TableCell>
                        <TableCell
                          className={`text-right tabular-nums text-[13px] font-medium ${
                            m.quantityDelta >= 0 ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}{" "}
                          {m.unit.abbreviation}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatCurrency(m.unitCost)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-[13px]">
                          {m.balanceAfter} {m.unit.abbreviation}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                          {m.notes || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* Stock Adjustment / Opening / Wastage Dialog */}
      <Dialog open={isAdjustOpen} onOpenChange={setIsAdjustOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Stock Movement</DialogTitle>
            <DialogDescription>
              Record opening stock, manual adjustments, wastage, or damaged goods.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecordAdjustment} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Warehouse *</Label>
                <Select value={adjWarehouseId} onValueChange={(v) => setAdjWarehouseId(v || "")}>
                  <SelectTrigger className="h-9">
                    <SelectValue>{selectedAdjWh?.name || "Select warehouse"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Movement Type *</Label>
                <Select value={adjType} onValueChange={(v) => setAdjType(v || "OPENING")}>
                  <SelectTrigger className="h-9">
                    <SelectValue>
                      {ADJUSTMENT_TYPES.find((t) => t.value === adjType)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ADJUSTMENT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Item *</Label>
                <Select value={adjProductId} onValueChange={(v) => setAdjProductId(v || "")}>
                  <SelectTrigger className="h-9">
                    <SelectValue>{selectedAdjProduct?.name || "Select item"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.unit.abbreviation})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adj-qty">
                  Quantity ({selectedAdjProduct?.unit.abbreviation ?? "unit"}) *
                </Label>
                <Input
                  id="adj-qty"
                  type="number"
                  min="0.0001"
                  step="any"
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adj-cost">Unit Cost (₹)</Label>
                <Input
                  id="adj-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={adjUnitCost}
                  onChange={(e) => setAdjUnitCost(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adj-date">Date *</Label>
                <Input
                  id="adj-date"
                  type="date"
                  value={adjDate}
                  onChange={(e) => setAdjDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adj-batch">Batch / Lot No. (Optional)</Label>
                <Input
                  id="adj-batch"
                  placeholder="LOT-001"
                  value={adjBatch}
                  onChange={(e) => setAdjBatch(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="adj-notes">Notes / Reason</Label>
                <Input
                  id="adj-notes"
                  placeholder="Physical stock verification / spoilage"
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAdjustOpen(false)}
                disabled={isSubmittingAdj}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmittingAdj}>
                Save Movement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inter-Warehouse Transfer Dialog */}
      <Dialog open={isTransferOpen} onOpenChange={setIsTransferOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Stock</DialogTitle>
            <DialogDescription>
              Move available inventory between two warehouses atomically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleTransfer} className="space-y-4">
            <div className="space-y-1.5">
              <Label>From Warehouse *</Label>
              <Select value={fromWhId} onValueChange={(v) => setFromWhId(v || "")}>
                <SelectTrigger className="h-9">
                  <SelectValue>{selectedFromWh?.name || "Select source"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>To Warehouse *</Label>
              <Select value={toWhId} onValueChange={(v) => setToWhId(v || "")}>
                <SelectTrigger className="h-9">
                  <SelectValue>{selectedToWh?.name || "Select destination"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Item *</Label>
              <Select value={trProductId} onValueChange={(v) => setTrProductId(v || "")}>
                <SelectTrigger className="h-9">
                  <SelectValue>{selectedTrProduct?.name || "Select item"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.unit.abbreviation})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tr-qty">Quantity *</Label>
                <Input
                  id="tr-qty"
                  type="number"
                  min="0.0001"
                  step="any"
                  value={trQty}
                  onChange={(e) => setTrQty(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-date">Date *</Label>
                <Input
                  id="tr-date"
                  type="date"
                  value={trDate}
                  onChange={(e) => setTrDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tr-notes">Notes</Label>
              <Input
                id="tr-notes"
                placeholder="Reason for transfer"
                value={trNotes}
                onChange={(e) => setTrNotes(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTransferOpen(false)}
                disabled={isSubmittingTransfer}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmittingTransfer}>
                Transfer Stock
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
