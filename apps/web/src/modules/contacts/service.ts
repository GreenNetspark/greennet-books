import {
  Prisma,
  type GstRegistrationType,
  type Party,
  type PartyRoleType,
  type PartyType,
} from "@prisma/client";
import type { TenantContext } from "@/shared/database";
import type { Customer } from "@/types/customer";
import { contactsRepository } from "./repository";
import type {
  CreateContactInput,
  ListContactsQuery,
  UpdateContactInput,
} from "./schema";

type PartyWithRoles = Party & { roles: { role: PartyRoleType }[] };

const GST_DISPLAY_MAP: Record<GstRegistrationType, string> = {
  REGISTERED: "Registered",
  UNREGISTERED: "Unregistered",
  COMPOSITION: "Composition",
  SEZ: "SEZ",
  OVERSEAS: "Overseas",
  CONSUMER: "Consumer",
};

function normalizePartyType(type: string): PartyType {
  return type.toUpperCase() === "INDIVIDUAL" ? "INDIVIDUAL" : "BUSINESS";
}

function normalizeGstType(value: string): GstRegistrationType {
  const upper = value.trim().toUpperCase();
  if (upper in GST_DISPLAY_MAP) {
    return upper as GstRegistrationType;
  }
  return "UNREGISTERED";
}

function normalizeStatus(value?: string): "ACTIVE" | "INACTIVE" | undefined {
  if (!value || value === "all") return undefined;
  return value.toUpperCase() === "INACTIVE" ? "INACTIVE" : "ACTIVE";
}

export function mapPartyToCustomerDto(party: PartyWithRoles): Customer & {
  roles: PartyRoleType[];
  village?: string;
  marketName?: string;
} {
  const openingBalance = Number(party.openingBalance);
  return {
    id: party.id,
    name: party.name,
    type: party.type === "INDIVIDUAL" ? "individual" : "business",
    contactPerson: party.contactPerson,
    email: party.email ?? "",
    mobile: party.mobile,
    gstRegistrationType: GST_DISPLAY_MAP[party.gstRegistrationType] ?? "Unregistered",
    gstin: party.gstin ?? undefined,
    placeOfSupply: party.placeOfSupply,
    paymentTerms: party.paymentTerms,
    creditLimit: party.creditLimit !== null ? Number(party.creditLimit) : undefined,
    openingBalance,
    // Until Invoice/Payment ledger posting (Phase 2), surface openingBalance as initial receivable.
    receivables: openingBalance,
    advanceBalance: 0,
    status: party.status === "INACTIVE" ? "inactive" : "active",
    billingAddress: party.billingAddress,
    shippingAddress: party.shippingAddress,
    notes: party.notes ?? undefined,
    createdAt: party.createdAt.toISOString(),
    roles: party.roles.map((r) => r.role),
    village: party.village ?? undefined,
    marketName: party.marketName ?? undefined,
  };
}

export const contactsService = {
  async list(ctx: TenantContext, query: ListContactsQuery) {
    const result = await contactsRepository.list(ctx, {
      role: query.role,
      query: query.query,
      status: normalizeStatus(query.status),
      type:
        query.type && query.type !== "all"
          ? normalizePartyType(query.type)
          : undefined,
      hasBalance: query.hasBalance === "true",
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      data: result.items.map(mapPartyToCustomerDto),
      total: result.total,
      summary: result.summary,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
      },
    };
  },

  async getById(ctx: TenantContext, id: string) {
    const party = await contactsRepository.findById(ctx, id);
    return party ? mapPartyToCustomerDto(party) : null;
  },

  async checkDuplicate(ctx: TenantContext, name?: string, gstin?: string, excludeId?: string) {
    return contactsRepository.findDuplicate(ctx, name, gstin, excludeId);
  },

  async create(ctx: TenantContext, input: CreateContactInput) {
    const billingAddress = input.billingAddress.trim();
    const shippingAddress = input.sameAsBilling
      ? billingAddress
      : input.shippingAddress.trim() || billingAddress;

    const created = await contactsRepository.create(ctx, {
      name: input.name.trim(),
      type: normalizePartyType(input.type),
      roles: input.roles,
      contactPerson: input.contactPerson?.trim() || input.name.trim(),
      email: input.email ? input.email.trim().toLowerCase() : null,
      mobile: input.mobile?.trim() || "",
      gstRegistrationType: normalizeGstType(input.gstRegistrationType),
      gstin: input.gstin ? input.gstin.trim().toUpperCase() : null,
      placeOfSupply: input.placeOfSupply?.trim() || "Karnataka",
      paymentTerms: input.paymentTerms?.trim() || "Due on Receipt",
      creditLimit:
        input.creditLimit !== null && input.creditLimit !== undefined && !Number.isNaN(input.creditLimit)
          ? input.creditLimit
          : null,
      openingBalance:
        input.openingBalance !== undefined && !Number.isNaN(input.openingBalance)
          ? input.openingBalance
          : 0,
      billingAddress,
      shippingAddress,
      village: input.village?.trim() || null,
      marketName: input.marketName?.trim() || null,
      bankAccountName: input.bankAccountName?.trim() || null,
      bankAccountNumber: input.bankAccountNumber?.trim() || null,
      bankIfsc: input.bankIfsc?.trim().toUpperCase() || null,
      notes: input.notes?.trim() || null,
      status: input.isDraft ? "INACTIVE" : "ACTIVE",
    });

    return mapPartyToCustomerDto(created);
  },

  async update(ctx: TenantContext, id: string, input: UpdateContactInput) {
    const patch: Prisma.PartyUpdateInput = {};

    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.type !== undefined) patch.type = normalizePartyType(input.type);
    if (input.contactPerson !== undefined) patch.contactPerson = input.contactPerson.trim();
    if (input.email !== undefined) patch.email = input.email ? input.email.trim().toLowerCase() : null;
    if (input.mobile !== undefined) patch.mobile = input.mobile.trim();
    if (input.gstRegistrationType !== undefined) {
      patch.gstRegistrationType = normalizeGstType(input.gstRegistrationType);
    }
    if (input.gstin !== undefined) {
      patch.gstin = input.gstin ? input.gstin.trim().toUpperCase() : null;
    }
    if (input.placeOfSupply !== undefined) patch.placeOfSupply = input.placeOfSupply.trim();
    if (input.paymentTerms !== undefined) patch.paymentTerms = input.paymentTerms.trim();
    if (input.creditLimit !== undefined) {
      patch.creditLimit = input.creditLimit !== null ? new Prisma.Decimal(input.creditLimit) : null;
    }
    if (input.openingBalance !== undefined) {
      patch.openingBalance = new Prisma.Decimal(input.openingBalance);
    }
    if (input.billingAddress !== undefined) patch.billingAddress = input.billingAddress.trim();
    if (input.shippingAddress !== undefined) patch.shippingAddress = input.shippingAddress.trim();
    if (input.sameAsBilling && input.billingAddress !== undefined) {
      patch.shippingAddress = input.billingAddress.trim();
    }
    if (input.village !== undefined) patch.village = input.village ? input.village.trim() : null;
    if (input.marketName !== undefined) patch.marketName = input.marketName ? input.marketName.trim() : null;
    if (input.bankAccountName !== undefined) {
      patch.bankAccountName = input.bankAccountName ? input.bankAccountName.trim() : null;
    }
    if (input.bankAccountNumber !== undefined) {
      patch.bankAccountNumber = input.bankAccountNumber ? input.bankAccountNumber.trim() : null;
    }
    if (input.bankIfsc !== undefined) {
      patch.bankIfsc = input.bankIfsc ? input.bankIfsc.trim().toUpperCase() : null;
    }
    if (input.notes !== undefined) patch.notes = input.notes ? input.notes.trim() : null;
    if (input.status !== undefined) {
      patch.status = normalizeStatus(input.status);
    }

    const updated = await contactsRepository.update(ctx, id, patch, input.roles);
    return updated ? mapPartyToCustomerDto(updated) : null;
  },

  async archive(ctx: TenantContext, id: string) {
    return contactsRepository.archive(ctx, id);
  },
};
