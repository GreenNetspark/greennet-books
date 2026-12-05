import { NextResponse } from "next/server";
import { AuthError, requireAuthSession } from "@/shared/auth/session";

export async function GET() {
  try {
    const session = await requireAuthSession();
    return NextResponse.json({
      data: session,
      error: null,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to resolve session." } },
      { status: 500 }
    );
  }
}
