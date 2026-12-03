import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

/** Keeps Supabase sessions in sync and protects authenticated product areas. */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isAxonClient = path === "/axon-client" || path.startsWith("/axon-client/");
  const isAxonClientLogin = path === "/axon-client/login";
  const isAxonClientManifest = path === "/axon-client/manifest.webmanifest";
  const needsLegacyLogin = path.startsWith("/painel") || path.startsWith("/nova-loja");
  const isLegacyLogin = path === "/entrar";

  // Public routes should not refresh the Supabase token on every request.
  // This avoids concurrent refreshes while the login and callback screens load.
  const needsAuthCheck =
    (isAxonClient && !isAxonClientLogin && !isAxonClientManifest) ||
    needsLegacyLogin ||
    isLegacyLogin;

  if (!needsAuthCheck) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      }
    }
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (isAxonClient && !isAxonClientLogin && !isAxonClientManifest && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/axon-client/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  if (needsLegacyLogin && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (isLegacyLogin && user) {
    const url = request.nextUrl.clone();
    url.pathname = "/painel";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"
  ]
};
