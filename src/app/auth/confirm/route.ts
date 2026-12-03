import type { EmailOtpType } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

// Supabase can issue different email token types depending on whether the
// address is new, already confirmed, or was invited through the previous flow.
const allowedEmailTypes: EmailOtpType[] = [
  "email",
  "signup",
  "magiclink",
  "invite"
];

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const requestedNext = searchParams.get("next") || "/axon-client/login?first_access=1";

  // Only allow local relative destinations to prevent an open redirect.
  const safeNext =
    requestedNext.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/axon-client/login?first_access=1";

  const errorUrl = new URL("/axon-client/login?invite_error=invalid", request.url);

  if (!tokenHash || !rawType || !allowedEmailTypes.includes(rawType as EmailOtpType)) {
    return NextResponse.redirect(errorUrl);
  }

  // Build the redirect response first. Supabase SSR writes the verified
  // session into this exact response; otherwise the browser can land on the
  // password screen without receiving its auth cookies.
  const response = NextResponse.redirect(new URL(safeNext, request.url));
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      }
    }
  });

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: rawType as EmailOtpType
  });

  if (error || !data.session) {
    console.error(
      "[axon-auth-confirm] Token verification failed:",
      error?.code || error?.message || "session_not_created"
    );
    return NextResponse.redirect(errorUrl);
  }

  return response;
}
