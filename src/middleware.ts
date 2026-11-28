import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

/** Mantém a sessão Supabase e protege as áreas autenticadas do produto. */
export async function middleware(request: NextRequest) {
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

  const path = request.nextUrl.pathname;
  const isAxonClient = path === "/axon-client" || path.startsWith("/axon-client/");
  const isAxonClientLogin = path === "/axon-client/login";
  const isAxonClientManifest = path === "/axon-client/manifest.webmanifest";
  const needsLegacyLogin = path.startsWith("/painel") || path.startsWith("/nova-loja");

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

  if (path === "/entrar" && user) {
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
