"use client";

import React, { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { IconMail, IconArrowLeft, IconCheck } from "@tabler/icons-react";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage("Please enter your registered email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await authClient.requestPasswordReset({
        email: email.trim().toLowerCase(),
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });

      if (error) {
        const message = error.message || "Unable to send password reset email.";
        setErrorMessage(message);
        toast.error(message);
        setIsSubmitting(false);
        return;
      }

      setSent(true);
      toast.success("Password reset instructions sent if the account exists.");
    } catch {
      const fallbackMsg = "Failed to request password reset. Please try again.";
      setErrorMessage(fallbackMsg);
      toast.error(fallbackMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="shadow-sm border-border">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl font-semibold tracking-tight text-foreground">
          Reset your password
        </CardTitle>
        <CardDescription>
          Enter your email address and we&apos;ll send you a reset link.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive font-medium"
          >
            {errorMessage}
          </div>
        )}

        {sent ? (
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 space-y-2">
            <div className="flex items-center gap-2 font-medium">
              <IconCheck className="size-4 shrink-0" stroke={2} />
              <span>Check your inbox</span>
            </div>
            <p className="text-xs text-emerald-700">
              If an account exists for <span className="font-medium">{email}</span>, a password
              reset link has been sent.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <div className="relative">
                <IconMail
                  className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none"
                  stroke={1.75}
                />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <Button type="submit" className="w-full" loading={isSubmitting}>
              Send Reset Link
            </Button>
          </form>
        )}
      </CardContent>

      <CardFooter className="justify-center border-t border-border pt-4">
        <Link
          href="/auth/sign-in"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          <IconArrowLeft className="size-3.5" stroke={2} />
          Back to Sign In
        </Link>
      </CardFooter>
    </Card>
  );
}
