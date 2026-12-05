/**
 * Validates a post-login redirect target so open-redirect attacks
 * (e.g., //evil.com or https://evil.com) are rejected.
 */
export function getSafeRedirectPath(
  candidate: string | null | undefined,
  fallback: string = "/dashboard"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}
