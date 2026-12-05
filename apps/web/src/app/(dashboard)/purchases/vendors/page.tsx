"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Power, Building2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import {
  GST_REGISTRATION_TYPES,
  INDIAN_STATES,
  PAYMENT_TERMS,
} from "@/features/customers/constants";
import { formatCurrency, formatPhoneNumber } from "@/lib/formatters";
import type { Customer } from "@/types/customer";

export default function VendorsPage() {
  const [vendors, setVendors] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Create Vendor Dialog State
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState<"business" | "individual">("business");
  const [contactPerson, setContactPerson] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [gstRegistrationType, setGstRegistrationType] = useState("Unregistered");
  const [gstin, setGstin] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("Karnataka");
  const [paymentTerms, setPaymentTerms] = useState("Net 30");
  const [openingBalance, setOpeningBalance] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");

  const loadVendors = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ role: "SUPPLIER" });
      if (query.trim()) params.set("query", query.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(`/api/contacts?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error?.message || "Failed to load vendors.");
      }
      setVendors(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vendors.");
    } finally {
      setIsLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const resetForm = () => {
    setName("");
    setType("business");
    setContactPerson("");
    setMobile("");
    setEmail("");
    setGstRegistrationType("Unregistered");
    setGstin("");
    setPlaceOfSupply("Karnataka");
    setPaymentTerms("Net 30");
    setOpeningBalance("");
    setBillingAddress("");
    setBankAccountNumber("");
    setBankIfsc("");
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          type,
          roles: ["SUPPLIER"],
          contactPerson: contactPerson.trim(),
          mobile: mobile.trim(),
          email: email.trim() || undefined,
          gstRegistrationType,
          gstin: gstin.trim() || undefined,
          placeOfSupply,
          paymentTerms,
          openingBalance: Number(openingBalance) || 0,
          billingAddress: billingAddress.trim(),
          sameAsBilling: true,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          bankIfsc: bankIfsc.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to create vendor.");
        return;
      }

      toast.success(`Vendor "${json.data.name}" created.`);
      setIsDialogOpen(false);
      resetForm();
      loadVendors();
    } catch {
      toast.error("Unable to create vendor right now.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (vendor: Customer) => {
    const nextStatus = vendor.status === "active" ? "INACTIVE" : "ACTIVE";
    try {
      const res = await fetch(`/api/contacts/${vendor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to update status.");
        return;
      }
      toast.success(
        `Vendor "${vendor.name}" marked as ${nextStatus === "ACTIVE" ? "Active" : "Inactive"}.`
      );
      loadVendors();
    } catch {
      toast.error("Unable to update vendor status.");
    }
  };

  const isGstinRequired = ["Registered", "Composition", "SEZ"].includes(gstRegistrationType);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Vendors & Suppliers"
        description="Manage suppliers, farmers, contractors, and vendor payables using the unified party directory."
        actions={
          <Button
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New Vendor</span>
          </Button>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-card border border-border rounded p-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search vendor name, GSTIN, mobile, email..."
          className="w-full sm:w-80"
        />
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || "all")}>
          <SelectTrigger className="w-40 h-9 text-[13px] rounded">
            <SelectValue>
              {statusFilter === "all"
                ? "All Statuses"
                : statusFilter === "active"
                ? "Active"
                : "Inactive"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <ErrorState title="Unable to load vendors" message={error} onRetry={loadVendors} />
      ) : isLoading ? (
        <LoadingState rows={6} />
      ) : vendors.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No vendors found"
          description="Add your first supplier or vendor to start recording purchase bills and settlements."
          action={
            <Button size="sm" onClick={() => setIsDialogOpen(true)} className="h-8 text-xs">
              <Plus className="size-3.5 mr-1" /> New Vendor
            </Button>
          }
        />
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Vendor Name</TableHead>
                <TableHead>GSTIN</TableHead>
                <TableHead>Phone / Email</TableHead>
                <TableHead>Terms</TableHead>
                <TableHead className="text-right">Opening Balance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vendors.map((vendor) => (
                <TableRow key={vendor.id}>
                  <TableCell>
                    <div className="font-medium text-[13.5px] text-foreground">{vendor.name}</div>
                    <div className="text-[11.5px] text-muted-foreground">
                      {vendor.contactPerson} · {vendor.type === "business" ? "Business" : "Individual"}
                    </div>
                  </TableCell>
                  <TableCell>
                    {vendor.gstin ? (
                      <div>
                        <div className="font-mono text-xs">{vendor.gstin}</div>
                        <div className="text-[11px] text-muted-foreground">{vendor.placeOfSupply}</div>
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="font-mono text-xs">{formatPhoneNumber(vendor.mobile)}</div>
                    {vendor.email && (
                      <div className="text-[11px] text-muted-foreground truncate max-w-[180px]">
                        {vendor.email}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{vendor.paymentTerms}</TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] font-medium">
                    {formatCurrency(vendor.openingBalance ?? 0)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={vendor.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleToggleStatus(vendor)}
                      className="gap-1"
                    >
                      <Power className="size-3" />
                      {vendor.status === "active" ? "Deactivate" : "Activate"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* New Vendor Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Vendor / Supplier</DialogTitle>
            <DialogDescription>
              Create a supplier record in the shared Contacts directory.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateVendor} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-name">Vendor Name *</Label>
                <Input
                  id="v-name"
                  placeholder="e.g. Kolar Tomato Growers"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-type">Vendor Type *</Label>
                <Select
                  value={type}
                  onValueChange={(v) => setType((v as "business" | "individual") || "business")}
                >
                  <SelectTrigger id="v-type" className="h-9">
                    <SelectValue>{type === "business" ? "Business" : "Individual"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="business">Business</SelectItem>
                    <SelectItem value="individual">Individual</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-cp">Contact Person *</Label>
                <Input
                  id="v-cp"
                  placeholder="Primary contact name"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-mobile">Mobile (10-digit) *</Label>
                <Input
                  id="v-mobile"
                  placeholder="9845012345"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-email">Email (Optional)</Label>
                <Input
                  id="v-email"
                  type="email"
                  placeholder="accounts@vendor.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-pos">Place of Supply *</Label>
                <Select value={placeOfSupply} onValueChange={(v) => setPlaceOfSupply(v || "Karnataka")}>
                  <SelectTrigger id="v-pos" className="h-9">
                    <SelectValue>{placeOfSupply}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.name}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-gst-type">GST Registration *</Label>
                <Select
                  value={gstRegistrationType}
                  onValueChange={(v) => setGstRegistrationType(v || "Unregistered")}
                >
                  <SelectTrigger id="v-gst-type" className="h-9">
                    <SelectValue>
                      {GST_REGISTRATION_TYPES.find((t) => t.value === gstRegistrationType)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {GST_REGISTRATION_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isGstinRequired ? (
                <div className="space-y-1.5">
                  <Label htmlFor="v-gstin">GSTIN *</Label>
                  <Input
                    id="v-gstin"
                    placeholder="29ABCDE1234F1Z5"
                    className="font-mono uppercase"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="v-terms">Payment Terms</Label>
                  <Select value={paymentTerms} onValueChange={(v) => setPaymentTerms(v || "Net 30")}>
                    <SelectTrigger id="v-terms" className="h-9">
                      <SelectValue>{paymentTerms}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_TERMS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="v-open">Opening Balance (₹)</Label>
                <Input
                  id="v-open"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-bank">Bank Account No. (Optional)</Label>
                <Input
                  id="v-bank"
                  placeholder="For vendor settlements"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="v-ifsc">IFSC Code (Optional)</Label>
                <Input
                  id="v-ifsc"
                  placeholder="SBIN0001234"
                  className="font-mono uppercase"
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="v-addr">Address *</Label>
                <Textarea
                  id="v-addr"
                  rows={2}
                  placeholder="Village / Shop / APMC Yard, City, State, PIN"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Create Vendor
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
