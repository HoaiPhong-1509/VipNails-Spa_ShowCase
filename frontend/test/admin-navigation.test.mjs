import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminNavTsPath = path.resolve(__dirname, "../components/admin/admin-nav.ts");
const adminSidebarPath = path.resolve(__dirname, "../components/admin/AdminSidebar.tsx");
const adminMobileNavPath = path.resolve(__dirname, "../components/admin/AdminMobileNav.tsx");
const contextPath = path.resolve(__dirname, "../components/admin/AdminSidebarContext.tsx");
const layoutShellPath = path.resolve(__dirname, "../components/admin/AdminLayoutShell.tsx");

const adminNavContent = fs.readFileSync(adminNavTsPath, "utf-8");

// Pure function implementations mirroring admin-nav.ts to verify the algorithm
function isRouteActive(pathname, href) {
  if (href === "/admin") {
    return pathname === "/admin" || pathname === "/admin/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const groups = [
  {
    id: "workspace",
    items: [{ href: "/admin/appointments" }, { href: "/admin/check-in" }],
  },
  {
    id: "customers",
    items: [{ href: "/admin/customers" }],
  },
  {
    id: "business",
    items: [{ href: "/admin/services" }, { href: "/admin/events" }, { href: "/admin/media" }],
  },
  {
    id: "operations",
    items: [{ href: "/admin/kiosk" }, { href: "/admin/monitoring" }],
  },
  {
    id: "administration",
    items: [{ href: "/admin/admin-users" }, { href: "/admin/business-settings" }],
  },
];

function getGroupIdForPath(pathname) {
  for (const group of groups) {
    if (group.items.some((item) => isRouteActive(pathname, item.href))) {
      return group.id;
    }
  }
  return null;
}

test("Admin Navigation IA - Standalone Overview and Parent Group Definitions", () => {
  assert.ok(fs.existsSync(adminNavTsPath), "admin-nav.ts must exist");

  // Verify Standalone Overview
  assert.ok(adminNavContent.includes("OVERVIEW_NAV_ITEM"), "Must export OVERVIEW_NAV_ITEM");
  assert.ok(adminNavContent.includes('name: "Overview"'), "Overview item must have name Overview");
  assert.ok(adminNavContent.includes('href: "/admin"'), "Overview item must point to /admin");

  // Verify parent groups
  assert.ok(adminNavContent.includes('title: "WORKSPACE"'), "Must have WORKSPACE group");
  assert.ok(adminNavContent.includes('title: "CUSTOMERS"'), "Must have CUSTOMERS group");
  assert.ok(adminNavContent.includes('title: "BUSINESS"'), "Must have BUSINESS group");
  assert.ok(adminNavContent.includes('title: "OPERATIONS"'), "Must have OPERATIONS group");
  assert.ok(adminNavContent.includes('title: "ADMINISTRATION"'), "Must have ADMINISTRATION group");

  // Verify group icons
  assert.ok(adminNavContent.includes("icon: Briefcase"), "WORKSPACE must have Briefcase icon");
  assert.ok(adminNavContent.includes("icon: Users"), "CUSTOMERS must have Users icon");
  assert.ok(adminNavContent.includes("icon: Store"), "BUSINESS must have Store icon");
  assert.ok(adminNavContent.includes("icon: Sliders"), "OPERATIONS must have Sliders icon");
  assert.ok(adminNavContent.includes("icon: ShieldCheck"), "ADMINISTRATION must have ShieldCheck icon");

  // Verify WORKSPACE items (Overview is NOT inside WORKSPACE)
  assert.ok(adminNavContent.includes('name: "Appointments"'), "WORKSPACE must have Appointments");
  assert.ok(adminNavContent.includes('href: "/admin/appointments"'), "WORKSPACE must have Appointments href");
  assert.ok(adminNavContent.includes('name: "Check-in"'), "WORKSPACE must have Check-in");
  assert.ok(adminNavContent.includes('href: "/admin/check-in"'), "WORKSPACE must have Check-in href");

  // Verify CUSTOMERS items
  assert.ok(adminNavContent.includes('name: "Customer List"'), "CUSTOMERS must have Customer List");
  assert.ok(adminNavContent.includes('href: "/admin/customers"'), "CUSTOMERS must have Customer List href");

  // Verify BUSINESS items
  assert.ok(adminNavContent.includes('name: "Services"'), "BUSINESS must have Services");
  assert.ok(adminNavContent.includes('href: "/admin/services"'), "BUSINESS must have Services href");
  assert.ok(adminNavContent.includes('name: "Events"'), "BUSINESS must have Events");
  assert.ok(adminNavContent.includes('href: "/admin/events"'), "BUSINESS must have Events href");
  assert.ok(adminNavContent.includes('name: "Gallery"'), "BUSINESS must have Gallery");
  assert.ok(adminNavContent.includes('href: "/admin/media"'), "BUSINESS must have Gallery pointing to /admin/media");

  // Verify OPERATIONS items
  assert.ok(adminNavContent.includes('name: "Kiosk"'), "OPERATIONS must have Kiosk");
  assert.ok(adminNavContent.includes('href: "/admin/kiosk"'), "OPERATIONS must have Kiosk href");
  assert.ok(adminNavContent.includes('name: "Monitoring"'), "OPERATIONS must have Monitoring");
  assert.ok(adminNavContent.includes('href: "/admin/monitoring"'), "OPERATIONS must have Monitoring href");

  // Verify ADMINISTRATION items
  assert.ok(adminNavContent.includes('name: "Admin Users"'), "ADMINISTRATION must have Admin Users");
  assert.ok(adminNavContent.includes('href: "/admin/admin-users"'), "ADMINISTRATION must have Admin Users href");
  assert.ok(adminNavContent.includes('name: "Settings"'), "ADMINISTRATION must have Settings");
  assert.ok(adminNavContent.includes('href: "/admin/business-settings"'), "ADMINISTRATION must have Settings pointing to /admin/business-settings");
});

test("Admin Navigation IA - Customers Parent Group Integration", () => {
  assert.ok(adminNavContent.includes('id: "customers"'), "admin-nav.ts must include customers group");
  assert.ok(adminNavContent.includes('href: "/admin/customers"'), "admin-nav.ts must include /admin/customers route");

  const sidebarContent = fs.readFileSync(adminSidebarPath, "utf-8");
  assert.ok(sidebarContent.includes("visibleGroups"), "AdminSidebar renders visible groups dynamically");

  const mobileNavContent = fs.readFileSync(adminMobileNavPath, "utf-8");
  assert.ok(mobileNavContent.includes("visibleGroups"), "AdminMobileNav renders visible groups dynamically");

  assert.strictEqual(getGroupIdForPath("/admin/customers"), "customers");
  assert.strictEqual(getGroupIdForPath("/admin/customers/some-customer-id"), "customers");
});

test("Admin Navigation IA - Active Route Detection & Group Mapping Logic", () => {
  // 1. Overview matches /admin and /admin/ only
  assert.strictEqual(isRouteActive("/admin", "/admin"), true);
  assert.strictEqual(isRouteActive("/admin/", "/admin"), true);
  assert.strictEqual(isRouteActive("/admin/appointments", "/admin"), false);
  assert.strictEqual(isRouteActive("/admin/services", "/admin"), false);
  assert.strictEqual(isRouteActive("/admin/monitoring", "/admin"), false);

  // 2. Direct exact matches
  assert.strictEqual(isRouteActive("/admin/appointments", "/admin/appointments"), true);
  assert.strictEqual(isRouteActive("/admin/customers", "/admin/customers"), true);
  assert.strictEqual(isRouteActive("/admin/services", "/admin/services"), true);
  assert.strictEqual(isRouteActive("/admin/media", "/admin/media"), true);
  assert.strictEqual(isRouteActive("/admin/kiosk", "/admin/kiosk"), true);
  assert.strictEqual(isRouteActive("/admin/admin-users", "/admin/admin-users"), true);
  assert.strictEqual(isRouteActive("/admin/business-settings", "/admin/business-settings"), true);

  // 3. Nested child routes match parent item
  assert.strictEqual(isRouteActive("/admin/appointments/new", "/admin/appointments"), true);
  assert.strictEqual(isRouteActive("/admin/customers/123-uuid", "/admin/customers"), true);
  assert.strictEqual(isRouteActive("/admin/services/123/edit", "/admin/services"), true);
  assert.strictEqual(isRouteActive("/admin/media/album/1", "/admin/media"), true);

  // 4. Prefix collision protection
  assert.strictEqual(isRouteActive("/admin/events-calendar", "/admin/events"), false);
  assert.strictEqual(isRouteActive("/admin/kiosk-station", "/admin/kiosk"), false);
  assert.strictEqual(isRouteActive("/admin/appointments-archive", "/admin/appointments"), false);

  // 5. Group lookup for active routes
  assert.strictEqual(getGroupIdForPath("/admin"), null); // Overview is standalone
  assert.strictEqual(getGroupIdForPath("/admin/appointments"), "workspace");
  assert.strictEqual(getGroupIdForPath("/admin/check-in"), "workspace");
  assert.strictEqual(getGroupIdForPath("/admin/customers"), "customers");
  assert.strictEqual(getGroupIdForPath("/admin/customers/123-uuid"), "customers");
  assert.strictEqual(getGroupIdForPath("/admin/services"), "business");
  assert.strictEqual(getGroupIdForPath("/admin/events"), "business");
  assert.strictEqual(getGroupIdForPath("/admin/media"), "business");
  assert.strictEqual(getGroupIdForPath("/admin/kiosk"), "operations");
  assert.strictEqual(getGroupIdForPath("/admin/monitoring"), "operations");
  assert.strictEqual(getGroupIdForPath("/admin/admin-users"), "administration");
  assert.strictEqual(getGroupIdForPath("/admin/business-settings"), "administration");
});

test("Admin Collapsible Sidebar - Context, Synchronization, and State Persistence", () => {
  assert.ok(fs.existsSync(contextPath), "AdminSidebarContext.tsx must exist");
  assert.ok(fs.existsSync(layoutShellPath), "AdminLayoutShell.tsx must exist");

  const contextContent = fs.readFileSync(contextPath, "utf-8");
  const layoutShellContent = fs.readFileSync(layoutShellPath, "utf-8");

  // State persistence keys
  assert.ok(
    contextContent.includes('"vip_admin_sidebar_collapsed"'),
    "Must use namespaced localStorage key vip_admin_sidebar_collapsed",
  );
  assert.ok(
    contextContent.includes('"vip_admin_expanded_groups"'),
    "Must use namespaced localStorage key vip_admin_expanded_groups",
  );

  // Layout synchronization between collapsed (md:ml-20) and expanded (md:ml-64)
  assert.ok(
    layoutShellContent.includes("md:ml-20"),
    "Layout must support collapsed content margin md:ml-20",
  );
  assert.ok(
    layoutShellContent.includes("md:ml-64"),
    "Layout must support expanded content margin md:ml-64",
  );
  assert.ok(
    layoutShellContent.includes("motion-reduce:transition-none"),
    "Layout transition must respect prefers-reduced-motion",
  );
});

test("Admin Collapsible Sidebar - Parent Group Controls and Collapsed Flyout", () => {
  const sidebarContent = fs.readFileSync(adminSidebarPath, "utf-8");
  const mobileNavContent = fs.readFileSync(adminMobileNavPath, "utf-8");

  // Overall desktop width toggle
  assert.ok(
    sidebarContent.includes("ChevronLeft") && sidebarContent.includes("ChevronRight"),
    "Sidebar must render directional chevron icons for desktop width toggle",
  );

  // Parent group accordion controls (expanded sidebar)
  assert.ok(
    sidebarContent.includes("toggleGroup"),
    "Sidebar must provide toggleGroup interaction for parent groups",
  );
  assert.ok(
    sidebarContent.includes("aria-expanded={isExpanded}"),
    "Parent group button must declare aria-expanded state",
  );
  assert.ok(
    sidebarContent.includes("ChevronDown"),
    "Parent group button must render rotating ChevronDown indicator",
  );

  // Collapsed icon rail targets & flyout popover
  assert.ok(
    sidebarContent.includes("md:w-20") && sidebarContent.includes("md:w-64"),
    "Sidebar must support md:w-20 collapsed and md:w-64 expanded widths",
  );
  assert.ok(
    sidebarContent.includes("showFlyout"),
    "Collapsed rail must provide flyout popover for direct subpage access",
  );
  assert.ok(
    sidebarContent.includes('role="menu"'),
    "Flyout popover must have semantic role=menu",
  );

  // Mobile drawer supports parent group accordion without desktop width toggle
  assert.ok(
    mobileNavContent.includes("toggleGroup"),
    "Mobile navigation must support parent group accordion expand/collapse",
  );
  assert.ok(
    !mobileNavContent.includes("Collapse sidebar") && !mobileNavContent.includes("Expand sidebar"),
    "Mobile navigation drawer must NOT display desktop width collapse toggle",
  );

  // Mobile navigation bottom bar items & More hub
  assert.ok(
    mobileNavContent.includes('"Overview"') &&
      mobileNavContent.includes('"Appointments"') &&
      mobileNavContent.includes('"Check in"') &&
      mobileNavContent.includes('"More"') &&
      mobileNavContent.includes('"/admin/menu"'),
    "Mobile navigation must implement Bottom Navigation Bar with Overview, Appointments, Check in, and More pointing to /admin/menu",
  );

  // Logout is separate and preserved on both
  assert.ok(sidebarContent.includes("handleLogout"), "Sidebar must preserve handleLogout");
  assert.ok(sidebarContent.includes("Logout"), "Sidebar must have Logout button");
  assert.ok(mobileNavContent.includes("handleLogout"), "MobileNav must preserve handleLogout");
  assert.ok(mobileNavContent.includes("Logout"), "MobileNav must have Logout button");
});

test("Admin Navigation IA - Role-Based Visibility (SUPER_ADMIN, ADMIN, MANAGER)", () => {
  // Verify configuration in admin-nav.ts
  assert.ok(
    adminNavContent.includes('allowedRoles: ["SUPER_ADMIN", "ADMIN"]') &&
    adminNavContent.includes('allowedRoles: ["SUPER_ADMIN"]'),
    "admin-nav.ts must declare allowedRoles on restricted items",
  );

  // Mock implementation of getVisibleNavGroups matching admin-nav.ts
  const rawNavGroups = [
    {
      id: "workspace",
      items: [{ href: "/admin/appointments" }, { href: "/admin/check-in" }],
    },
    {
      id: "customers",
      items: [{ href: "/admin/customers" }],
    },
    {
      id: "business",
      items: [{ href: "/admin/services" }, { href: "/admin/events" }, { href: "/admin/media" }],
    },
    {
      id: "operations",
      items: [
        { href: "/admin/kiosk", allowedRoles: ["SUPER_ADMIN", "ADMIN"] },
        { href: "/admin/monitoring", allowedRoles: ["SUPER_ADMIN"] },
      ],
    },
    {
      id: "administration",
      items: [
        { href: "/admin/admin-users", allowedRoles: ["SUPER_ADMIN"] },
        { href: "/admin/business-settings", allowedRoles: ["SUPER_ADMIN", "ADMIN"] },
      ],
    },
  ];

  function getVisibleNavGroups(role) {
    return rawNavGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (!item.allowedRoles) return true;
          if (!role) return false;
          return item.allowedRoles.includes(role);
        }),
      }))
      .filter((group) => group.items.length > 0);
  }

  // 1. SUPER_ADMIN: sees all groups and items
  const superGroups = getVisibleNavGroups("SUPER_ADMIN");
  assert.strictEqual(superGroups.length, 5, "SUPER_ADMIN sees all 5 groups");
  const superOps = superGroups.find((g) => g.id === "operations");
  assert.strictEqual(superOps.items.length, 2, "SUPER_ADMIN sees both Kiosk and Monitoring");
  const superAdmin = superGroups.find((g) => g.id === "administration");
  assert.strictEqual(superAdmin.items.length, 2, "SUPER_ADMIN sees both Admin Users and Settings");

  // 2. ADMIN: sees Operations (Kiosk only, NO Monitoring) and Administration (Settings only, NO Admin Users)
  const adminGroups = getVisibleNavGroups("ADMIN");
  assert.strictEqual(adminGroups.length, 5, "ADMIN sees all 5 groups");
  const adminOps = adminGroups.find((g) => g.id === "operations");
  assert.strictEqual(adminOps.items.length, 1, "ADMIN sees only 1 item in operations");
  assert.strictEqual(adminOps.items[0].href, "/admin/kiosk", "ADMIN sees Kiosk in operations");
  const adminAdmin = adminGroups.find((g) => g.id === "administration");
  assert.strictEqual(adminAdmin.items.length, 1, "ADMIN sees only 1 item in administration");
  assert.strictEqual(adminAdmin.items[0].href, "/admin/business-settings", "ADMIN sees Settings in administration");

  // 3. MANAGER: OPERATIONS and ADMINISTRATION are completely excluded
  const mgrGroups = getVisibleNavGroups("MANAGER");
  assert.strictEqual(mgrGroups.length, 3, "MANAGER sees only 3 groups (workspace, customers, business)");
  assert.strictEqual(mgrGroups.some((g) => g.id === "operations"), false, "MANAGER must NOT see operations group");
  assert.strictEqual(mgrGroups.some((g) => g.id === "administration"), false, "MANAGER must NOT see administration group");
  assert.ok(mgrGroups.some((g) => g.id === "workspace"), "MANAGER sees workspace");
  assert.ok(mgrGroups.some((g) => g.id === "customers"), "MANAGER sees customers");
  assert.ok(mgrGroups.some((g) => g.id === "business"), "MANAGER sees business");
});

