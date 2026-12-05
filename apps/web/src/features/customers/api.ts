import { Customer } from "@/types/customer";
import { CustomerFormValues } from "./schema";

export interface GetCustomersParams {
  query?: string;
  status?: string; // "all" | "active" | "inactive"
  type?: string; // "all" | "business" | "individual"
  hasBalance?: boolean;
  stateOverride?: "normal" | "empty" | "error" | "permission_denied";
}

export interface CustomersResponse {
  data: Customer[];
  total: number;
  summary: {
    totalReceivables: number;
    totalAdvances: number;
    activeCount: number;
    totalCount: number;
  };
}

/**
 * Fetch customers for the active organization from /api/contacts.
 */
export async function getCustomers(
  params: GetCustomersParams = {}
): Promise<CustomersResponse> {
  if (params.stateOverride === "error") {
    throw new Error("Failed to load customer records from financial engine.");
  }
  if (params.stateOverride === "permission_denied") {
    throw new Error("PERMISSION_DENIED: You do not have permissions to view customer accounts.");
  }
  if (params.stateOverride === "empty") {
    return {
      data: [],
      total: 0,
      summary: {
        totalReceivables: 0,
        totalAdvances: 0,
        activeCount: 0,
        totalCount: 0,
      },
    };
  }

  const search = new URLSearchParams();
  search.set("role", "CUSTOMER");
  if (params.query?.trim()) search.set("query", params.query.trim());
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.type && params.type !== "all") search.set("type", params.type);
  if (params.hasBalance) search.set("hasBalance", "true");

  const response = await fetch(`/api/contacts?${search.toString()}`, {
    method: "GET",
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error(`PERMISSION_DENIED: ${payload?.error?.message || "Access denied."}`);
    }
    throw new Error(payload?.error?.message || "Failed to load customers.");
  }

  return {
    data: payload.data ?? [],
    total: payload.total ?? 0,
    summary: payload.summary ?? {
      totalReceivables: 0,
      totalAdvances: 0,
      activeCount: 0,
      totalCount: 0,
    },
  };
}

/**
 * Check if a contact name or GSTIN already exists in the active organization.
 */
export async function checkDuplicate(
  name: string,
  gstin?: string
): Promise<{
  isDuplicate: boolean;
  reason?: string;
}> {
  const search = new URLSearchParams();
  if (name.trim()) search.set("name", name.trim());
  if (gstin?.trim()) search.set("gstin", gstin.trim());

  const response = await fetch(`/api/contacts/check-duplicate?${search.toString()}`, {
    method: "GET",
    cache: "no-store",
  });

  if (!response.ok) {
    return { isDuplicate: false };
  }

  const payload = await response.json().catch(() => null);
  return payload?.data ?? { isDuplicate: false };
}

/**
 * Create a new customer in PostgreSQL via /api/contacts.
 */
export async function createCustomer(
  input: CustomerFormValues,
  isDraft: boolean = false
): Promise<Customer> {
  const response = await fetch("/api/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...input,
      roles: ["CUSTOMER"],
      isDraft,
      creditLimit: Number.isNaN(input.creditLimit) ? null : input.creditLimit ?? null,
      openingBalance: Number.isNaN(input.openingBalance) ? 0 : input.openingBalance ?? 0,
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Failed to create customer.");
  }

  return payload.data;
}

/**
 * Toggle customer active/inactive status via PATCH /api/contacts/[id].
 */
export async function toggleCustomerStatus(
  id: string,
  currentStatus?: Customer["status"]
): Promise<Customer> {
  let statusToSet: "ACTIVE" | "INACTIVE";

  if (currentStatus) {
    statusToSet = currentStatus === "active" ? "INACTIVE" : "ACTIVE";
  } else {
    const getRes = await fetch(`/api/contacts/${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
    const getPayload = await getRes.json().catch(() => null);
    if (!getRes.ok || !getPayload?.data) {
      throw new Error(getPayload?.error?.message || "Customer not found");
    }
    statusToSet = getPayload.data.status === "active" ? "INACTIVE" : "ACTIVE";
  }

  const patchRes = await fetch(`/api/contacts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: statusToSet }),
  });

  const patchPayload = await patchRes.json().catch(() => null);
  if (!patchRes.ok || !patchPayload?.data) {
    throw new Error(patchPayload?.error?.message || "Failed to update customer status.");
  }

  return patchPayload.data;
}
