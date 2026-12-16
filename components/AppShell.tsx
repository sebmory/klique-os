"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useUser } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { Header } from "@/components/app-shell/Header";
import { ModuleGuideForRoute } from "@/components/app-shell/ModuleGuide";
import { Sidebar } from "@/components/app-shell/Sidebar";
import { setAuthenticatedContentStorageRole } from "@/services/content-storage-access";

type AppShellProps = {
  children: ReactNode;
};

type ClerkUserAccessState = {
  role: string | null;
  isAthlete: boolean;
  athleteId: string | null;
  partnerId: string | null;
  workspaceId: string | null;
  status: string | null;
  clerkDisplayName: string | null;
  partnerProfileLabel: "Expert" | "Partenaire" | "Partenaire / Expert" | null;
  isCreative: boolean;
  isAgent: boolean;
};

type AccessLoadStatus = "loading" | "authorized" | "denied" | "error";

const sidebarStorageKey = "klique-sidebar-collapsed";

export const isPublicAppShellRoute = (pathname: string): boolean =>
  pathname === "/"
  || pathname === "/athletes"
  || pathname.startsWith("/athletes/")
  || pathname.startsWith("/sign-in")
  || pathname.startsWith("/sign-up")
  || pathname === "/agent/activate"
  || pathname === "/agent/consent"
  || pathname.startsWith("/dossier/")
  || pathname === "/access-pending"
  || pathname === "/pass"
  || pathname === "/join/pass";

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const isPublicRoute = isPublicAppShellRoute(pathname);
  const clerkDisplayName =
    user?.fullName
    || [user?.firstName, user?.lastName].filter(Boolean).join(" ")
    || user?.primaryEmailAddress?.emailAddress
    || user?.emailAddresses?.[0]?.emailAddress
    || null;
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(sidebarStorageKey) === "true";
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userAccess, setUserAccess] = useState<ClerkUserAccessState>({
    role: null,
    isAthlete: false,
    athleteId: null,
    partnerId: null,
    workspaceId: null,
    status: null,
    clerkDisplayName: null,
    partnerProfileLabel: null,
    isCreative: false,
    isAgent: false,
  });
  const [accessLoadStatus, setAccessLoadStatus] = useState<AccessLoadStatus>("loading");
  const [accessLoadAttempt, setAccessLoadAttempt] = useState(0);
  const [authorizedClerkUserId, setAuthorizedClerkUserId] = useState<string | null>(null);

  useEffect(() => {
    window.localStorage.setItem(sidebarStorageKey, String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    if (isPublicRoute) {
      return;
    }

    let cancelled = false;

    const loadUserAccess = async () => {
      setAccessLoadStatus("loading");
      setAuthorizedClerkUserId(null);
      setAuthenticatedContentStorageRole(null);

      const denyAccess = () => {
        if (cancelled) return;
        setAuthorizedClerkUserId(null);
        setAccessLoadStatus("denied");
        router.replace("/access-pending");
      };

      try {
        const response = await fetch("/api/clerk/access", { credentials: "include", cache: "no-store" });
        if (!response.ok) {
          if (!cancelled) {
            setAuthorizedClerkUserId(null);
            setAccessLoadStatus("error");
          }
          return;
        }

        const data = await response.json();
        if (cancelled) {
          return;
        }

        const access = data?.userAccess ?? null;
        const creativeAccess = data?.creativeAccess ?? null;
        const agentAccess = data?.agentAccess ?? null;
        const isActiveCreative = data?.permissions?.isCreative === true
          && creativeAccess?.status === "active"
          && creativeAccess?.creativeProfileStatus === "active";
        const isActiveAgent = agentAccess?.status === "active"
          && typeof agentAccess?.workspaceId === "string"
          && agentAccess.workspaceId.trim().length > 0
          && typeof agentAccess?.agencyId === "string"
          && agentAccess.agencyId.trim().length > 0;
        const hasWorkspace = typeof access?.workspaceId === "string" && access.workspaceId.trim().length > 0;
        const hasActiveAccess =
          access?.status === "active" &&
          hasWorkspace &&
          (access?.role === "admin" ||
            access?.role === "media" ||
            (access?.role === "athlete" && typeof access?.athleteId === "string" && access.athleteId.trim().length > 0) ||
            (access?.role === "partner_expert" && typeof access?.partnerId === "string" && access.partnerId.trim().length > 0));

        if (!hasActiveAccess && !isActiveCreative && !isActiveAgent) {
          denyAccess();
          return;
        }

        setAuthenticatedContentStorageRole(access?.role ?? (isActiveCreative ? "creative" : null));

        const resolvedDisplayName =
          clerkDisplayName ||
          data?.clerkUser?.email ||
          data?.clerkUser?.id ||
          null;

        let partnerProfileLabel: ClerkUserAccessState["partnerProfileLabel"] = null;
        if (access?.role === "partner_expert") {
          try {
            const partnerResponse = await fetch("/api/partners", { credentials: "include", cache: "no-store" });
            if (partnerResponse.ok) {
              const partnerPayload = await partnerResponse.json();
              const ownPartner = Array.isArray(partnerPayload?.partners) ? partnerPayload.partners[0] : null;
              const type = String(ownPartner?.type ?? ownPartner?.relationType ?? "").trim().toLowerCase();
              partnerProfileLabel = ownPartner?.expertKlique || type.includes("expert")
                ? "Expert"
                : type.includes("partenaire")
                  ? "Partenaire"
                  : "Partenaire / Expert";
            }
          } catch {
            partnerProfileLabel = "Partenaire / Expert";
          }
        }

        setUserAccess({
          role: access?.role ?? (isActiveCreative ? "creative" : null),
          isAthlete: Boolean(data?.permissions?.isAthlete && data?.permissions?.isActive),
          athleteId: access?.athleteId ?? null,
          partnerId: access?.partnerId ?? null,
          workspaceId: access?.workspaceId ?? agentAccess?.workspaceId ?? null,
          status: access?.status ?? agentAccess?.status ?? null,
          clerkDisplayName: resolvedDisplayName,
          partnerProfileLabel,
          isCreative: isActiveCreative,
          isAgent: isActiveAgent,
        });
        setAuthorizedClerkUserId(user?.id ?? null);
        setAccessLoadStatus("authorized");
      } catch {
        if (!cancelled) {
          setAuthorizedClerkUserId(null);
          setAccessLoadStatus("error");
        }
      }
    };

    loadUserAccess();

    return () => {
      cancelled = true;
    };
  }, [
    isPublicRoute,
    accessLoadAttempt,
    clerkDisplayName,
    router,
    user?.id,
  ]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, []);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (
    accessLoadStatus === "loading"
    || accessLoadStatus === "authorized" && authorizedClerkUserId !== (user?.id ?? null)
  ) {
    return (
      <main
        role="status"
        aria-live="polite"
        style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#6b7280" }}
      >
        Chargement…
      </main>
    );
  }

  if (accessLoadStatus === "error") {
    return (
      <main
        role="alert"
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <div>
          <p>Impossible de charger l’application.</p>
          <button type="button" onClick={() => setAccessLoadAttempt((attempt) => attempt + 1)}>
            Réessayer
          </button>
        </div>
      </main>
    );
  }

  if (accessLoadStatus !== "authorized") {
    return null;
  }

  return (
    <div className={collapsed ? "klique-app is-collapsed" : "klique-app"}>
      <Sidebar
        pathname={pathname}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        userRole={userAccess.role}
        userIsAthlete={userAccess.isAthlete}
        userIsMedia={userAccess.role === "media" && userAccess.status === "active"}
        userIsPartner={userAccess.role === "partner_expert" && userAccess.status === "active"}
        userIsCreative={userAccess.isCreative}
        userIsAgent={userAccess.isAgent}
        userPartnerLabel={userAccess.partnerProfileLabel}
        userName={userAccess.clerkDisplayName}
      />

      <div className="klique-main-layout">
        <Header
          pathname={pathname}
          onOpenMobileSidebar={() => setMobileOpen(true)}
          notificationsEnabled={
            userAccess.status === "active"
            && ["admin", "athlete", "media", "partner_expert"].includes(userAccess.role ?? "")
          }
          isAdmin={userAccess.role === "admin"}
          isAthlete={userAccess.role === "athlete"}
          userName={userAccess.clerkDisplayName}
          userRole={userAccess.role}
        />
        <main className="klique-main-content">
          <ModuleGuideForRoute route={pathname} role={userAccess.role} />
          {children}
        </main>
      </div>
    </div>
  );
}
