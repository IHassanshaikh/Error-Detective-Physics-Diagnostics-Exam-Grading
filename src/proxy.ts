import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Server-side route guard: examiner/student areas are no longer served to signed-out users or to
 * the wrong role (APIs already enforce this; this stops the empty app shell from rendering).
 */
const SESSION_COOKIE = "ed_session";

function secretKey(): Uint8Array | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("replace-with")) {
    if (process.env.NODE_ENV === "production") return null;
    return new TextEncoder().encode("error-detective-local-dev-secret-change-in-prod-32chars");
  }
  return new TextEncoder().encode(secret);
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requiredRole = pathname.startsWith("/examiner") ? "EXAMINER" : "STUDENT";

  const toLogin = () => {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  };

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const key = secretKey();
  if (!token || !key) return toLogin();

  try {
    const { payload } = await jwtVerify(token, key);
    const role = payload.role;
    if (role !== requiredRole) {
      const home = role === "EXAMINER" ? "/examiner/dashboard" : role === "STUDENT" ? "/student/dashboard" : "/login";
      return NextResponse.redirect(new URL(home, request.url));
    }
    return NextResponse.next();
  } catch {
    const res = toLogin();
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }
}

export const config = {
  matcher: ["/examiner/:path*", "/student/:path*"],
};
