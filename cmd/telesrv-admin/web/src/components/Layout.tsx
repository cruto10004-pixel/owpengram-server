import { ChevronsLeft, ChevronsRight, LogOut, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../api";
import { LanguageSwitch, useI18n } from "../i18n";
import { navSections, visibleTabs, activeSectionId, sectionById, matchTab } from "../nav";
import { usePermissions } from "../permissions";
import { type Navigate, type RouteState, routeSubtitle, routeTitle } from "../routing";
import { ThemeSwitch } from "../theme";
import { AppLink } from "./AppLink";
import { AppBackground } from "./AppBackground";
import { SectionTabs } from "./SectionTabs";
import { withBase } from "../lib/base";

export function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="brand compact brand-elevated">
        <span className="brand-mark"><img src={withBase("/logo.png")} alt="" /></span>
        <span>
          <strong>OwpenGram</strong>
          <small>{"Admin Console"}</small>
        </span>
      </div>
      <div className="loader-bar" />
    </div>
  );
}

export function Shell({
  actor,
  apiLayers,
  build,
  version,
  update,
  route,
  navigate,
  onLogout,
  children
}: {
  actor: string;
  apiLayers?: number[];
  build?: { commit: string; short_commit: string; dirty: boolean; build_time: string };
  version?: string;
  update?: { available: boolean; latest?: string; url?: string; notes?: string };
  route: RouteState;
  navigate: Navigate;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { can } = usePermissions();
  const activeId = activeSectionId(route.path, can);
  const activeSection = activeId ? sectionById(activeId) : undefined;
  const sectionTabs = activeSection ? visibleTabs(activeSection, can) : [];
  // Top bar naming: "Parent / tab" only where there is a tab bar; a
  // single-tab section shows just its own title. Avoids the old
  // subtitle/title duplication and any "console" text.
  const showParent = sectionTabs.length > 1;
  const parentLabel = activeSection ? t(activeSection.labelKey) : "";
  const currentTab = matchTab(sectionTabs, route.path);
  const titleLabel = currentTab ? t(currentTab.labelKey) : routeTitle(route.path, t);

  function toggleNav() {
    setNavCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem("owpengram.nav.collapsed", next ? "1" : "0");
      } catch {
        // Not being able to remember the choice is not a reason to refuse it.
      }
      return next;
    });
  }

  // The page heading lives in the top bar; pages portal their title and
  // actions into these two elements (see pageHeader.tsx).
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ title: titleSlot, actions: actionsSlot }), [titleSlot, actionsSlot]);
  const section = routeSection(route.path);
  const serverUpdate = useMemo(() => ({ version, update }), [version, update]);

  // Every older table whose rows carry a "Details" link opens that record from
  // anywhere in the row, like DataTable does; controls inside the row keep
  // their own clicks.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("button, a, input, select, textarea, label")) return;
      const row = target.closest(".data-table tbody tr");
      const link = row?.querySelector<HTMLElement>(".row-link");
      if (link) link.click();
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const [addServerLinkOpen, setAddServerLinkOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");

  // "Connect" is the short-cut version of Share: instead of showing a link to
  // copy elsewhere, it opens the owpg://addserver link (host+port only --
  // see the Go handler's doc comment for why nothing else ever goes in it)
  // right here in this browser, so if an OwpenGram client is registered for
  // that scheme on this machine, it launches straight into "Add Server"
  // pre-filled for the server this very admin panel manages, fetching the
  // rest (name/description/key) straight from it.
  async function connectThisServer() {
    setConnecting(true);
    setConnectError("");
    try {
      const result = await api.addServerLink();
      window.location.href = result.link;
    } catch (err) {
      setConnectError(errorMessage(err));
    } finally {
      setConnecting(false);
    }
  }
  // Server identity (name/icon) is admin-editable per Server Settings ->
  // Server identity, and takes over the sidebar branding when set -- the
  // operator's own server should look like their server, not like the
  // "OwpenGram" reference build, once they've bothered to configure it.
  // Only fetched for sessions that can even see Server Settings; a session
  // without that permission just gets the default branding.
  const [identity, setIdentity] = useState<{ name: string; iconExt?: string } | null>(null);
  useEffect(() => {
    if (!can("server.manage")) return;
    const load = () => {
      api.serverIdentity()
        .then((info) => setIdentity({ name: info.name, iconExt: info.icon_ext }))
        .catch(() => undefined);
    };
    load();
    // Server Settings fires this after saving a name/description/icon so the
    // sidebar and tab rebrand without a full page reload.
    window.addEventListener("telesrv:identity-changed", load);
    return () => window.removeEventListener("telesrv:identity-changed", load);
  }, [can]);
  const [brandIconFailed, setBrandIconFailed] = useState(false);
  const brandName = identity?.name?.trim() || "telesrv";
  const brandIconSrc = identity?.iconExt && !brandIconFailed ? api.serverIconURL() : withBase("/logo.png");

  // The browser tab (title + favicon) follows the same custom-identity
  // override as the sidebar brand above, so a re-labeled server actually
  // looks like itself in the tab strip too, not just inside the app.
  useEffect(() => {
    document.title = `${brandName} Admin`;
  }, [brandName]);
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    const linkEl = link;
    const src = identity?.iconExt && !brandIconFailed ? api.serverIconURL() : withBase("/logo.png");
    // Browsers render the favicon file as-is -- they don't apply the sidebar's
    // border-radius to it -- so a square upload used to show square in the tab
    // strip while the sidebar showed the same file as a circle. Bake the same
    // rounded-square mask into the actual pixels so the tab matches the app.
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) {
        return;
      }
      const size = 64;
      // 30% matches --radius of the .brand-mark in 01-foundation.css, so the
      // tab strip and the sidebar show the same silhouette.
      const radius = size * 0.3;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        linkEl.href = src;
        return;
      }
      ctx.save();
      ctx.beginPath();
      // roundRect is not in every browser this panel supports, so the path is
      // built from four arcs and two lines by hand.
      ctx.moveTo(radius, 0);
      ctx.lineTo(size - radius, 0);
      ctx.arcTo(size, 0, size, radius, radius);
      ctx.lineTo(size, size - radius);
      ctx.arcTo(size, size, size - radius, size, radius);
      ctx.lineTo(radius, size);
      ctx.arcTo(0, size, 0, size - radius, radius);
      ctx.lineTo(0, radius);
      ctx.arcTo(0, 0, radius, 0, radius);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, 0, 0, size, size);
      ctx.restore();
      linkEl.href = canvas.toDataURL("image/png");
    };
    img.onerror = () => {
      // Cross-origin or load failure: fall back to the raw image rather
      // than leaving the tab with no favicon at all.
      if (!cancelled) {
        linkEl.href = src;
      }
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.iconExt, brandIconFailed]);
  // Third-party verification is additionally hidden by default (not fully
  // finished) regardless of what the session was granted -- see permissions.tsx.
  const thirdPartyVerificationHidden = useThirdPartyVerificationHidden();
  // Donations are a server-wide feature switch (TELESRV_DONATIONS_ENABLED),
  // not a right -- see permissions.tsx. Off by default only if the operator
  // turned it off; the config default is on.
  const donationsEnabled = useDonationsEnabled();
  async function logout() {
    await api.logout().catch(() => undefined);
    // Drop the cached figures with the session. Without this the next operator
    // to sign in on this tab would open the dashboard on the previous one's
    // numbers -- briefly, but from an account that may not be allowed to see
    // them at all.
    clearAdminCache();
    onLogout();
  }

  return (
    <div className={`shell ${navCollapsed ? "shell--nav-collapsed" : ""}`.trim()}>
      <aside className="sidebar">
        <AppLink className="brand" href="/" navigate={navigate}>
          <span className="brand-mark"><img src={brandIconSrc} alt={brandName} onError={() => setBrandIconFailed(true)} /></span>
          <span>
            <strong>{brandName}</strong>
            <small>{"Admin Console"}</small>
          </span>
        </AppLink>
        <div className="sidebar-label">{t("layout.navigation")}</div>
        <nav className="nav-list" aria-label={t("layout.primaryNav")}>
          {navSections.map((section) => {
            const tabs = visibleTabs(section, can);
            // A section the session holds none of the rights for is not shown:
            // every one of its routes is gated, so the row could only lead to a
            // denial screen. A section with exactly one visible tab still gets a
            // row -- that is the section's whole reason to exist.
            if (tabs.length === 0) {
              return null;
            }
            const Icon = section.icon;
            return (
              <NavLink
                key={section.id}
                icon={<Icon size={16} />}
                href={tabs[0].path}
                navigate={navigate}
                active={section.id === activeId}
              >
                {t(section.labelKey)}
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-status">
          <span className="sidebar-label">{`Version: ${version ?? ""}`}</span>
          {update?.available && update.url && (
            <a
              className="sidebar-label sidebar-update"
              href={update.url}
              target="_blank"
              rel="noopener noreferrer"
              title={update.notes || "Open the release page"}
            >
              {`Update available: ${update.latest ?? ""}`}
            </a>
          )}
          {apiLayers && apiLayers.length > 0 && (
            <span className="sidebar-label sidebar-api-layer" title={`Layers: ${apiLayers.join(", ")}`}>
              {`API layers: ${formatLayerRanges(apiLayers)}`}
            </span>
          )}
          {build?.short_commit && (
            <span className="sidebar-label sidebar-build" title={build.commit + (build.dirty ? " (uncommitted changes)" : "")}>
              {`Build: ${build.short_commit}${build.dirty ? "+" : ""}`}
            </span>
          )}
        </div>
        {canManageServer && (
          <div className="sidebar-server-actions">
            <button
              className="btn ghost sidebar-server-action"
              type="button"
              title={"Connect this browser's client to this server"}
              disabled={connecting}
              onClick={() => void connectThisServer()}
            >
              <PlugConnection /> {"Connect"}
            </button>
            <button
              className="btn ghost sidebar-server-action"
              type="button"
              title={"Share server (get an add-server link)"}
              onClick={() => setAddServerLinkOpen(true)}
            >
              <Link /> {"Share"}
            </button>
          </div>
        )}
        {connectError && <div className="sidebar-server-action-error">{connectError}</div>}
        {addServerLinkOpen && <AddServerLinkModal onClose={() => setAddServerLinkOpen(false)} />}
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            {showParent && parentLabel && <div className="eyebrow">{parentLabel}</div>}
            <h1>{titleLabel}</h1>
          </div>
          <div className="topbar-actions">
            <div className="topbar-page-actions" ref={setActionsSlot} />
            <span className="actor-pill" title={actor}><Person /> {actor}</span>
            <button className="icon-btn" type="button" onClick={logout} aria-label={"Log out"} title={"Log out"}>
              <ArrowRightFromSquare />
            </button>
          </div>
        </header>
        <main className="content">
          {activeId && <SectionTabs sectionId={activeId} active={route.path} navigate={navigate} />}
          {children}
        </main>
      </div>
      {/* Behind everything, fixed to the viewport. The sidebar and topbar paint
          over it, so it shows through the working area only. */}
      <AppBackground className="app-background--workspace" />
    </div>
  );
}

function NavLink({
  href,
  navigate,
  icon,
  children,
  active
}: {
  href: string;
  navigate: Navigate;
  icon?: ReactNode;
  children: ReactNode;
  // Computed by the caller from the nav table, which knows every sibling route
  // of the section. A section's row lights up on its detail pages too, so the
  // operator keeps their bearings inside /accounts/42.
  active: boolean;
}) {
  return (
    <AppLink className={`nav-item ${active ? "active" : ""}`} href={href} navigate={navigate}>
      {icon}
      <span>{children}</span>
    </AppLink>
  );
}

// NavSection groups a handful of NavLinks under a collapsible header -- the
// sidebar outgrew a flat list once every feature area got its own entry (21
// rows, forcing a scrollbar even on a normal window). Grouping mirrors
// permissionGroups in ../permissions.tsx on purpose: an operator who already
// learned that taxonomy from the Operators permission editor finds the same
// categories here, not a second one to learn.
//
// Collapsed sidebar mode (icon rail) renders children directly with no
// header/indent -- an accordion makes no sense once labels are gone anyway,
// and this keeps that mode exactly as flat as it always was.
function NavSection({
  title,
  icon,
  route,
  paths,
  collapsed,
  children
}: {
  title: string;
  icon: ReactNode;
  route: RouteState;
  paths: string[];
  collapsed: boolean;
  children: ReactNode;
}) {
  const active = paths.some((p) => route.path === p || route.path.startsWith(`${p}/`));
  const storageKey = `owpengram.nav.section.${title}`;
  const [open, setOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored !== null) return stored === "1";
    } catch {
      // Falls through to the default below.
    }
    return active;
  });

  // Landing on a route inside a collapsed section (a bookmark, a link from
  // elsewhere) opens it -- an operator should not have to separately find
  // "expand" before seeing where they already are.
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  function toggle() {
    setOpen((current) => {
      const next = !current;
      try {
        localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        // Not being able to remember the choice is not a reason to refuse it.
      }
      return next;
    });
  }

  if (collapsed) {
    return <>{children}</>;
  }

  return (
    <div className={`nav-section ${active ? "active" : ""} ${open ? "open" : ""}`.trim()}>
      <button type="button" className="nav-section-toggle" onClick={toggle} aria-expanded={open}>
        {icon}
        <span>{title}</span>
        <ChevronDown width={12} height={12} className="nav-section-chevron" aria-hidden="true" />
      </button>
      {open && <div className="nav-children">{children}</div>}
    </div>
  );
}
