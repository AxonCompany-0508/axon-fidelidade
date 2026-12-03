import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const allowedEmailTypes: EmailOtpType[] = ["signup", "email"];

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const requestedNext = searchParams.get("next") || "/axon-client/login?first_access=1";

  const safeNext =
    requestedNext.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/axon-client/login?first_access=1";

  const errorUrl = new URL("/axon-client/login?invite_error=invalid", request.url);

  if (!tokenHash || !rawType || !allowedEmailTypes.includes(rawType as EmailOtpType)) {
    return NextResponse.redirect(errorUrl);
  }

  const supabase = criarClienteServidor();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: rawType as EmailOtpType
  });

  if (error) {
    return NextResponse.redirect(errorUrl);
  }

  return NextResponse.redirect(new URL(safeNext, request.url));
}
