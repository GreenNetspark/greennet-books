"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { IconBook, IconBuilding, IconShieldCheck } from "@tabler/icons-react";
import { INDIAN_STATES } from "@/features/customers/constants";
import {
  createOrganizationSchema,
  type CreateOrganizationInput,
  INDUSTRY_OPTIONS,
  ORG_GST_TYPES,
} from "@/modules/organization/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function OnboardingPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: {
      name: "",
      legalName: "",
      primaryIndustry: "GENERAL" as CreateOrganizationInput["primaryIndustry"],
      stateName: "Karnataka",
      stateCode: "29",
      gstRegistrationType: "UNREGISTERED" as CreateOrganizationInput["gstRegistrationType"],
      gstin: "",
      pan: "",
      fiscalYearStartMonth: 4,
      branchName: "Main Branch",
      branchAddress: "",
    },
  });

  const watchedGstType = watch("gstRegistrationType");
  const showGstin = ["REGISTERED", "COMPOSITION", "SEZ"].includes(watchedGstType);

  const onSubmit = async (values: CreateOrganizationInput) => {
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      const result = await response.json();
      if (!response.ok) {
        toast.error(result?.error?.message || "Failed to create organization.");
        setIsSubmitting(false);
        return;
      }

      toast.success(`"${result.data.name}" is ready with default Chart of Accounts!`);
      router.replace("/dashboard");
      router.refresh();
    } catch {
      toast.error("Unable to create organization right now. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="h-14 border-b border-border bg-[#1e2639] text-white flex items-center justify-between px-4 sm:px-8">
        <Link href="/dashboard" className="flex items-center gap-2.5 focus:outline-none">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-white shadow-xs">
            <IconBook className="size-5" stroke={1.8} />
          </div>
          <span className="font-semibold text-[15px] tracking-tight text-white">
            GreenNet Books
          </span>
        </Link>

        <div className="flex items-center gap-1.5 text-xs text-slate-300">
          <IconShieldCheck className="size-4 text-emerald-400" stroke={1.75} />
          <span>Organization Setup</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <Card className="w-full max-w-2xl shadow-sm border-border">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
              <IconBuilding className="size-4" stroke={2} />
              <span>Workspace Onboarding</span>
            </div>
            <CardTitle className="text-xl font-semibold tracking-tight text-foreground">
              Set up your organization
            </CardTitle>
            <CardDescription>
              This creates your tenant workspace, default branch, open Indian financial year, and standard Chart of Accounts.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
              {/* Business & Industry */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="name">
                    Business / Organization Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="name"
                    placeholder="e.g. Sri Lakshmi Agro Commission Agency"
                    {...register("name")}
                  />
                  {errors.name && (
                    <p className="text-xs text-destructive font-medium">{errors.name.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="primaryIndustry">
                    Primary Business Type <span className="text-destructive">*</span>
                  </Label>
                  <Controller
                    name="primaryIndustry"
                    control={control}
                    render={({ field }) => {
                      const label =
                        INDUSTRY_OPTIONS.find((opt) => opt.value === field.value)?.label ??
                        "Select business type";
                      return (
                        <Select
                          value={field.value}
                          onValueChange={(val) =>
                            field.onChange(val as CreateOrganizationInput["primaryIndustry"])
                          }
                        >
                          <SelectTrigger id="primaryIndustry" className="h-9">
                            <SelectValue placeholder="Select business type">{label}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {INDUSTRY_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stateName">
                    Business State / UT <span className="text-destructive">*</span>
                  </Label>
                  <Controller
                    name="stateName"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={(val) => {
                          if (!val) return;
                          field.onChange(val);
                          const matched = INDIAN_STATES.find((s) => s.name === val);
                          if (matched) {
                            setValue("stateCode", matched.code);
                          }
                        }}
                      >
                        <SelectTrigger id="stateName" className="h-9">
                          <SelectValue placeholder="Select state">{field.value}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {INDIAN_STATES.map((st) => (
                            <SelectItem key={st.code} value={st.name}>
                              {st.name} ({st.code})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              </div>

              {/* GST & Tax */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                <div className="space-y-1.5">
                  <Label htmlFor="gstRegistrationType">
                    GST Registration Type <span className="text-destructive">*</span>
                  </Label>
                  <Controller
                    name="gstRegistrationType"
                    control={control}
                    render={({ field }) => {
                      const label =
                        ORG_GST_TYPES.find((t) => t.value === field.value)?.label ??
                        "Select GST type";
                      return (
                        <Select
                          value={field.value}
                          onValueChange={(val) =>
                            field.onChange(val as CreateOrganizationInput["gstRegistrationType"])
                          }
                        >
                          <SelectTrigger id="gstRegistrationType" className="h-9">
                            <SelectValue placeholder="Select GST type">{label}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {ORG_GST_TYPES.map((t) => (
                              <SelectItem key={t.value} value={t.value}>
                                {t.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    }}
                  />
                </div>

                {showGstin ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="gstin">
                      GSTIN <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="gstin"
                      placeholder="29ABCDE1234F1Z5"
                      className="font-mono uppercase"
                      maxLength={15}
                      {...register("gstin")}
                    />
                    {errors.gstin && (
                      <p className="text-xs text-destructive font-medium">{errors.gstin.message}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="pan">Business PAN (Optional)</Label>
                    <Input
                      id="pan"
                      placeholder="ABCDE1234F"
                      className="font-mono uppercase"
                      maxLength={10}
                      {...register("pan")}
                    />
                  </div>
                )}
              </div>

              {/* Default Branch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                <div className="space-y-1.5">
                  <Label htmlFor="branchName">
                    Primary Branch / Market Yard <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="branchName"
                    placeholder="Main Branch"
                    {...register("branchName")}
                  />
                  {errors.branchName && (
                    <p className="text-xs text-destructive font-medium">
                      {errors.branchName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="legalName">Legal Name (Optional)</Label>
                  <Input
                    id="legalName"
                    placeholder="Same as business name if blank"
                    {...register("legalName")}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="branchAddress">Branch Address (Optional)</Label>
                  <Textarea
                    id="branchAddress"
                    rows={2}
                    placeholder="APMC Yard / Shop No., Street, City, PIN"
                    {...register("branchAddress")}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button type="submit" loading={isSubmitting}>
                  Complete Setup &amp; Continue
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
