import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (!pathname.startsWith("/admin") && !pathname.startsWith("/lecturer") && !pathname.startsWith("/student/dashboard") && !pathname.startsWith("/media")) {
    return NextResponse.next();
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginPath =
      pathname.startsWith("/admin") ? "/admin-login" :
      pathname.startsWith("/lecturer") ? "/lecturer-login" :
      pathname.startsWith("/media") ? "/media-login" :
      "/student-login";
    return NextResponse.redirect(new URL(loginPath, request.url));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", user.id)
    .maybeSingle();

  const role = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/lecturer")
      ? "lecturer"
      : pathname.startsWith("/media")
        ? "media"
        : "student";

  if (!profile?.active || profile.role !== role) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/lecturer/:path*", "/student/dashboard/:path*", "/media/:path*"],
};
