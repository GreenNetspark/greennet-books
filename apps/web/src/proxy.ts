import { auth } from "@/lib/auth/server";

export default auth.middleware({
  loginUrl: "/auth/sign-in",
  publicRoutes: ["/"],
});

export const config = {
  // Protect all UI pages; API routes enforce requireAuthSession() directly and return JSON 401/403.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/).*)"],
};
