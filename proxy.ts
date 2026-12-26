import { NextRequest, NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { getLocalUserAccessProfileByClerkUserId } from "@/lib/clerk-access/service";
import { getAgentAccessContext } from "@/lib/agents/repository";
import { isAgentAccessEnabled } from "@/lib/agents/fixtures";
import { isAthleteVisibleToExternalRoles } from "@/lib/public-athletes";

const isPublicRoute = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/internal/partner-application-sync",
  "/api/internal/partner-introduction-outbox",
  "/api/public/agent-consent",
  "/api/public/agent-authorizations",
  "/agent/consent",
  "/agent/authorizations",
  "/__clerk/(.*)",
]);

const accessPendingPath = "/access-pending";

const isApiRoute = (pathname: string): boolean => pathname === "/api" || pathname.startsWith("/api/");

export const isAgentFeatureRoute = (pathname: string): boolean =>
  pathname === "/agent"
  || pathname.startsWith("/agent/")
  || pathname === "/athlete/agent"
  || pathname.startsWith("/athlete/agent/")
  || pathname === "/settings/agent-agencies"
  || pathname.startsWith("/settings/agent-agencies/")
  || pathname.startsWith("/dossier/")
  || pathname === "/api/agent"
  || pathname.startsWith("/api/agent/")
  || pathname.startsWith("/api/admin/agent-")
  || pathname === "/api/athlete/agent"
  || pathname.startsWith("/api/athlete/agent/")
  || pathname === "/api/public/agent-consent"
  || pathname === "/api/public/agent-authorizations"
  || pathname === "/api/public/agent-permission-extensions"
  || pathname.startsWith("/api/recruitment-dossiers/")
  || pathname.startsWith("/api/internal/agent-");

const agentFeatureDisabledResponse = (request: NextRequest) =>
  isApiRoute(request.nextUrl.pathname)
    ? NextResponse.json({ error: "Ressource indisponible." }, { status: 404 })
    : NextResponse.redirect(new URL("/", request.url));

export const isPublicMembershipPlansApi = (pathname: string, method: string): boolean =>
  pathname === "/api/public/membership-plans" && method === "GET";

export const isPublicKliqueStatsApi = (pathname: string, method: string): boolean =>
  pathname === "/api/public/klique-stats" && method === "GET";

export const isScheduledSportsWatchRefreshCron = (
  pathname: string,
  method: string,
): boolean =>
  pathname === "/api/internal/sports-watch-refresh" && method === "GET";

export const isScheduledAgentMandateExpiration = (
  pathname: string,
  method: string,
): boolean =>
  pathname === "/api/internal/agent-mandate-expiration" && method === "GET";

export const isScheduledAgentConsentDelivery = (
  pathname: string,
  method: string,
): boolean =>
  pathname === "/api/internal/agent-external-consent-delivery" && method === "GET";

export const isScheduledAgentExternalPassportRefresh = (
  pathname: string,
  method: string,
): boolean =>
  pathname === "/api/internal/agent-external-passport-refresh" && method === "GET";

export const isPublicHomePage = (pathname: string): boolean => pathname === "/";

export const isPublicAthletesPage = (pathname: string, method: string): boolean =>
  method === "GET" && (pathname === "/athletes" || pathname.startsWith("/athletes/"));

export const isPublicSeoMetadataRoute = (pathname: string, method: string): boolean =>
  method === "GET" && (pathname === "/robots.txt" || pathname === "/sitemap.xml");

export const isProspectMembershipOrderApi = (pathname: string, method: string): boolean =>
  pathname === "/api/join/pass/order"
  && (method === "GET" || method === "POST" || method === "DELETE");

export const isPublicPassPage = (pathname: string): boolean => pathname === "/pass";

export const isPublicRecruitmentDossierRoute = (pathname: string, method: string): boolean =>
  method === "GET"
  && (
    pathname.startsWith("/dossier/")
    || /^\/api\/recruitment-dossiers\/public\/[^/]+\/pdf$/.test(pathname)
  );

export const isPublicPermissionExtensionRoute = (
  pathname: string,
  method: string,
): boolean =>
  (pathname === "/agent/permission-request" && method === "GET")
  || (
    pathname === "/api/public/agent-permission-extensions"
    && (method === "GET" || method === "POST")
  );

export const isProspectPassPage = (pathname: string): boolean => pathname === "/join/pass";

export const isAdminPartnerBenefitReservationAuditApi = (pathname: string, method: string): boolean =>
  pathname === "/api/admin/partner-benefit-reservations" && method === "GET";

export const isPartnerApplicationSyncWebhook = (pathname: string, method: string): boolean =>
  pathname === "/api/internal/partner-application-sync" && method === "POST";

export const isAthleteAllowedRoute = (pathname: string, method: string): boolean => {
  if (pathname === "/api/notifications") {
    return method === "GET" || method === "PATCH";
  }

  if (pathname === "/api/athlete-news-reports") {
    return method === "GET" || method === "POST";
  }
  if (/^\/api\/athlete-news-reports\/[^/]+\/photo$/.test(pathname)) {
    return method === "GET";
  }

  if (pathname === "/api/athlete/partner-contact-requests") {
    return method === "GET";
  }
  if (/^\/api\/athlete\/partner-contact-requests\/[^/]+$/.test(pathname)) {
    return method === "GET";
  }
  if (/^\/api\/athlete\/partner-contact-requests\/[^/]+\/contact$/.test(pathname)) {
    return method === "GET";
  }
  if (/^\/api\/athlete\/partner-contact-requests\/[^/]+\/(?:response|report)$/.test(pathname)) {
    return method === "POST";
  }

  // Lecture seule des ressources du Hub : la creation et la couverture restent reservees a l Admin.
  if (pathname === "/api/hub-resources" && method === "GET") {
    return true;
  }

  // L athlete lit ses demandes media liees et repond au consentement : aucune autre action.
  if (pathname === "/api/media-requests") {
    return method === "GET" || method === "PATCH";
  }

  // L athlete consulte uniquement ses propres lots medias.
  if (pathname === "/api/athlete-media-bank") {
    return method === "GET";
  }

  // L athlete lit ses journees media et repond a l invitation : aucune autre action.
  if (pathname === "/api/media-days") {
    return method === "GET" || method === "PATCH";
  }

  if (pathname === "/api/athlete/subscription") {
    return method === "GET";
  }

  if (pathname === "/api/athlete/passport") {
    return method === "GET";
  }

  if (pathname === "/api/athlete/agent" || pathname === "/api/athlete/agent/agencies") {
    return method === "GET" || method === "POST" || method === "PATCH";
  }

  if (pathname === "/api/athlete/subscription/content-requests") {
    return method === "GET" || method === "POST";
  }

  if (pathname === "/api/athlete/membership-order") {
    return method === "GET" || method === "POST" || method === "DELETE";
  }

  if (pathname === "/api/athlete/partner-benefits") {
    return method === "GET" || method === "POST";
  }

  if (/^\/api\/athlete\/partner-benefit-reservations\/[^/]+$/.test(pathname)) {
    return method === "PATCH";
  }

  if (
    pathname === "/athlete/services"
    || pathname === "/api/athlete/services"
    || pathname === "/api/athlete/service-requests"
    || pathname === "/api/athlete/klique-visibility"
  ) {
    return true;
  }

  if (pathname === "/api/athlete/session-requests") {
    return method === "GET" || method === "POST" || method === "PATCH";
  }

  if (pathname === "/athlete" || pathname.startsWith("/athlete/")) {
    return true;
  }

  if (pathname === "/athlete/community" || pathname.startsWith("/athlete/community/")) {
    return true;
  }

  if (pathname === "/api/clerk/access" || pathname.startsWith("/api/clerk/access/")) {
    return true;
  }

  if (pathname === "/api/athletes" || pathname.startsWith("/api/athletes/")) {
    return true;
  }

  if (pathname === "/api/partners" || pathname.startsWith("/api/partners/")) {
    return true;
  }

  if (pathname === "/api/athlete-distinctions" || pathname.startsWith("/api/athlete-distinctions/")) {
    return true;
  }

  if (pathname === "/api/contact-requests" || pathname.startsWith("/api/contact-requests/")) {
    return true;
  }

  if (pathname === "/api/hub-opportunities" || pathname.startsWith("/api/hub-opportunities/")) {
    return true;
  }

  if (pathname === "/api/hub-opportunity-slots" || pathname.startsWith("/api/hub-opportunity-slots/")) {
    return true;
  }

  if (pathname === "/api/hub-community" || pathname.startsWith("/api/hub-community/")) {
    return true;
  }

  return false;
};

export const isMediaAllowedRoute = (pathname: string): boolean =>
  pathname === "/contents"
  || pathname === "/contents/create"
  || pathname === "/contents/create/result"
  || pathname === "/media-desk"
  || /^\/media-desk\/[^/]+$/.test(pathname)
  || pathname === "/media/athletes"
  || /^\/media\/athletes\/[^/]+$/.test(pathname);

// Le media consulte les sujets en lecture seule : toute ecriture reste reservee a l Admin.
export const isMediaAllowedApi = (pathname: string, method: string): boolean => {
  if (pathname === "/api/clerk/access") return method === "GET";
  if (pathname === "/api/notifications") return method === "GET" || method === "PATCH";
  if (pathname === "/api/media-subjects") return method === "GET";
  if (/^\/api\/media-subjects\/[^/]+$/.test(pathname)) return method === "GET";
  if (pathname === "/api/media-requests") return method === "GET" || method === "POST";
  if (pathname === "/api/media-bank") return method === "GET";
  if (pathname === "/api/ai-credits/balance") return method === "GET";
  if (pathname === "/api/media-subscriptions") return method === "GET";
  if (pathname === "/api/media/athletes") return method === "GET";
  if (/^\/api\/media\/athletes\/[^/]+$/.test(pathname)) return method === "GET";
  if (pathname === "/api/content/generate") return method === "POST";
  if (pathname === "/api/contents/generate/interview") return method === "POST";
  if (pathname === "/api/context/collect") return method === "POST";
  if (pathname === "/api/contents/generate/article") return method === "POST";
  if (pathname === "/api/contents/storage/drafts") return method === "GET" || method === "POST";
  if (/^\/api\/contents\/storage\/drafts\/[^/]+$/.test(pathname)) {
    return method === "GET" || method === "PATCH";
  }
  if (pathname === "/api/contents/storage/variants") return method === "GET" || method === "POST";
  if (/^\/api\/contents\/storage\/variants\/[^/]+$/.test(pathname)) return method === "GET";
  if (pathname === "/api/contents/storage/sessions") return method === "POST";
  if (/^\/api\/contents\/storage\/sessions\/[^/]+$/.test(pathname)) return method === "GET";
  if (pathname === "/api/contents/packs/after-match") return method === "GET" || method === "POST";
  if (/^\/api\/contents\/packs\/after-match\/[^/]+$/.test(pathname)) return method === "GET";
  if (/^\/api\/contents\/packs\/after-match\/[^/]+\/resume$/.test(pathname)) return method === "POST";

  return false;
};

export const isPartnerAllowedPage = (pathname: string): boolean => {
  return pathname === "/partner"
    || pathname === "/partner/athletes"
    || pathname === "/partner/benefit-reservations"
    || pathname === "/partner/community"
    || pathname === "/partner/contact-requests"
    || /^\/partner\/contact-requests\/[^/]+$/.test(pathname)
    || /^\/partner\/athletes\/[^/]+$/.test(pathname);
};

export const isPartnerAllowedApi = (pathname: string, method: string): boolean => {
  return (pathname === "/api/notifications" && (method === "GET" || method === "PATCH"))
    || pathname === "/api/clerk/access"
    || pathname === "/api/partners"
    || (pathname === "/api/partner/community" && method === "GET")
    || (pathname === "/api/partner/opportunities" && method === "GET")
    || (pathname === "/api/partner/benefits" && method === "GET")
    || (pathname === "/api/partner/benefit-reservations" && method === "GET")
    || (/^\/api\/partner\/benefit-reservations\/[^/]+$/.test(pathname) && method === "PATCH")
    || (pathname === "/api/partner/resources" && method === "GET")
    || (/^\/api\/partner\/resources\/[^/]+$/.test(pathname) && method === "GET")
    || (pathname === "/api/partner/contact-requests" && (method === "GET" || method === "POST"))
    || (/^\/api\/partner\/contact-requests\/[^/]+$/.test(pathname) && method === "GET")
    || pathname === "/api/partner/athletes"
    || /^\/api\/partner\/athletes\/[^/]+$/.test(pathname);
};

export const isCreativeAllowedRoute = (pathname: string, method: string): boolean =>
  pathname === "/creative"
  || pathname.startsWith("/creative/")
  || pathname === "/api/creative/missions"
  || pathname === "/api/creative/profile"
  || pathname === "/api/creative/production-missions"
  || (
    pathname === "/api/creative/availability"
    && (method === "GET" || method === "POST" || method === "PATCH" || method === "DELETE")
  )
  || (pathname === "/api/clerk/access" && method === "GET");

export const isAgentAllowedRoute = (pathname: string, method: string): boolean =>
  pathname === "/agent"
  || pathname.startsWith("/agent/")
  || pathname === "/api/clerk/access"
  || (pathname === "/api/notifications" && (method === "GET" || method === "PATCH"))
  || pathname === "/api/agent"
  || pathname.startsWith("/api/agent/");

export const isHiddenExternalAthleteProfileRoute = (pathname: string): boolean => {
  const match = /^\/(?:partner|media)\/athletes\/([^/]+)$/.exec(pathname);
  if (!match) return false;

  try {
    return !isAthleteVisibleToExternalRoles(decodeURIComponent(match[1]));
  } catch {
    return false;
  }
};

const apiAccessDenied = () => NextResponse.json({ error: "Accès refusé." }, { status: 403 });

type ProxyAuth = {
  protect: () => Promise<unknown>;
};

type CallableProxyAuth = ProxyAuth & (() => Promise<{ userId?: string | null }>);

const isUnauthenticatedPublicRequest = (request: NextRequest): boolean => {
  const { pathname } = request.nextUrl;

  return isPublicRoute(request)
    || isPublicHomePage(pathname)
    || isPublicAthletesPage(pathname, request.method)
    || isPublicSeoMetadataRoute(pathname, request.method)
    || isPublicPassPage(pathname)
    || isPublicRecruitmentDossierRoute(pathname, request.method)
    || isPublicPermissionExtensionRoute(pathname, request.method)
    || isPublicKliqueStatsApi(pathname, request.method)
    || isPublicMembershipPlansApi(pathname, request.method)
    || isScheduledSportsWatchRefreshCron(pathname, request.method)
    || isScheduledAgentMandateExpiration(pathname, request.method)
    || isScheduledAgentConsentDelivery(pathname, request.method)
    || isScheduledAgentExternalPassportRefresh(pathname, request.method);
};

export const handleKliqueProxyRequest = async (
  auth: ProxyAuth,
  request: NextRequest,
) => {
  const { pathname } = request.nextUrl;

  if (isAgentFeatureRoute(pathname) && !isAgentAccessEnabled()) {
    return agentFeatureDisabledResponse(request);
  }

  if (isUnauthenticatedPublicRequest(request)) {
    return NextResponse.next();
  }

  const authResult = typeof auth === "function" ? await (auth as CallableProxyAuth)() : null;
  const clerkUserId = authResult?.userId ?? null;
  await auth.protect();

  if (isProspectPassPage(pathname) || isProspectMembershipOrderApi(pathname, request.method)) {
    return NextResponse.next();
  }

  if (pathname === accessPendingPath) {
    return NextResponse.next();
  }

  if (pathname === "/agent/activate" || pathname === "/api/agent/activate") {
    return NextResponse.next();
  }

  if (!clerkUserId) {
    return isApiRoute(pathname)
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/sign-in", request.url));
  }

  const profile = await getLocalUserAccessProfileByClerkUserId(clerkUserId);
  const agentContext = await getAgentAccessContext(clerkUserId);
  const access = profile?.userAccess;
  const creativeAccess = profile?.creativeAccess;
  const hasWorkspace = Boolean(access?.workspaceId?.trim());
  const hasActiveUserAccess =
    access?.status === "active" &&
    hasWorkspace &&
    (access.role === "admin" ||
      access.role === "media" ||
      (access.role === "athlete" && Boolean(access.athleteId?.trim())) ||
      (access.role === "partner_expert" && Boolean(access.partnerId?.trim())));
  const hasActiveCreativeAccess =
    creativeAccess?.status === "active"
    && creativeAccess.creativeProfileStatus === "active"
    && Boolean(creativeAccess.workspaceId?.trim())
    && Boolean(creativeAccess.creativeProfileId?.trim());
  const hasActiveAgentAccess = Boolean(
    agentContext
    && agentContext.agency.status === "active"
    && agentContext.membership.status === "active"
    && agentContext.membership.workspaceId.trim()
    && agentContext.membership.agencyId.trim(),
  );

  if (!hasActiveUserAccess && !hasActiveCreativeAccess && !hasActiveAgentAccess) {
    return isApiRoute(pathname)
      ? NextResponse.next()
      : NextResponse.redirect(new URL(accessPendingPath, request.url));
  }

  if (hasActiveAgentAccess && isAgentAllowedRoute(pathname, request.method)) {
    return NextResponse.next();
  }

  if (!hasActiveUserAccess || !access) {
    if (hasActiveAgentAccess) {
      return isApiRoute(pathname)
        ? apiAccessDenied()
        : NextResponse.redirect(new URL("/agent", request.url));
    }
    if (hasActiveCreativeAccess && isCreativeAllowedRoute(pathname, request.method)) {
      return NextResponse.next();
    }
    return isApiRoute(pathname)
      ? apiAccessDenied()
      : NextResponse.redirect(new URL("/creative", request.url));
  }

  const adminAuditPath = "/api/admin/partner-benefit-reservations";
  if (
    access.role === "admin"
    && (pathname === adminAuditPath || pathname.startsWith(`${adminAuditPath}/`))
    && !isAdminPartnerBenefitReservationAuditApi(pathname, request.method)
  ) {
    return apiAccessDenied();
  }

  if (hasActiveCreativeAccess && isCreativeAllowedRoute(pathname, request.method)) {
    return NextResponse.next();
  }

  if (access.role === "athlete" && !isAthleteAllowedRoute(pathname, request.method)) {
    return isApiRoute(pathname)
      ? apiAccessDenied()
      : NextResponse.redirect(new URL("/athlete", request.url));
  }

  if (access.role === "partner_expert") {
    if (isHiddenExternalAthleteProfileRoute(pathname)) {
      return new NextResponse(null, { status: 404 });
    }
    if (isApiRoute(pathname) && !isPartnerAllowedApi(pathname, request.method)) {
      return apiAccessDenied();
    }
    if (!isApiRoute(pathname) && !isPartnerAllowedPage(pathname)) {
      return NextResponse.redirect(new URL("/partner", request.url));
    }
  }

  if (access.role === "media") {
    if (isHiddenExternalAthleteProfileRoute(pathname)) {
      return new NextResponse(null, { status: 404 });
    }
    const isMediaAthleteDirectory = pathname === "/media/athletes"
      || /^\/media\/athletes\/[^/]+$/.test(pathname)
      || pathname === "/api/media/athletes"
      || /^\/api\/media\/athletes\/[^/]+$/.test(pathname);
    if (isMediaAthleteDirectory && !access.mediaId?.trim()) {
      return isApiRoute(pathname)
        ? apiAccessDenied()
        : NextResponse.redirect(new URL(accessPendingPath, request.url));
    }
    if (isApiRoute(pathname)) {
      if (!isMediaAllowedApi(pathname, request.method)) {
        return apiAccessDenied();
      }
    } else if (!isMediaAllowedRoute(pathname)) {
      return NextResponse.redirect(new URL("/media-desk", request.url));
    }
  }

  return NextResponse.next();
};

const protectedKliqueProxy = clerkMiddleware(
  handleKliqueProxyRequest,
  {
    signInUrl: "/sign-in",
  },
);

export default function proxy(
  request: NextRequest,
  event: Parameters<typeof protectedKliqueProxy>[1],
) {
  if (isAgentFeatureRoute(request.nextUrl.pathname) && !isAgentAccessEnabled()) {
    return agentFeatureDisabledResponse(request);
  }

  if (isUnauthenticatedPublicRequest(request)) {
    return NextResponse.next();
  }

  return protectedKliqueProxy(request, event);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};