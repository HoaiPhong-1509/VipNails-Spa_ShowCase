import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const listPagePath = path.resolve(__dirname, "../app/admin/(dashboard)/customers/page.tsx");
const detailPagePath = path.resolve(__dirname, "../app/admin/(dashboard)/customers/[id]/page.tsx");
const adminNavPath = path.resolve(__dirname, "../components/admin/admin-nav.ts");
const contextPath = path.resolve(__dirname, "../components/admin/AdminSidebarContext.tsx");

test("Customers Module - Route Files and Navigation Configuration Exist", () => {
  assert.ok(fs.existsSync(listPagePath), "Customer list page file must exist at /admin/customers/page.tsx");
  assert.ok(fs.existsSync(detailPagePath), "Customer detail page file must exist at /admin/customers/[id]/page.tsx");
  assert.ok(fs.existsSync(adminNavPath), "admin-nav.ts must exist");
  assert.ok(fs.existsSync(contextPath), "AdminSidebarContext.tsx must exist");

  const adminNav = fs.readFileSync(adminNavPath, "utf-8");
  assert.ok(adminNav.includes('id: "customers"'), "Navigation config must declare 'customers' group");
  assert.ok(adminNav.includes('title: "CUSTOMERS"'), "Navigation group title must be 'CUSTOMERS'");
  assert.ok(adminNav.includes('href: "/admin/customers"'), "Navigation item must point to /admin/customers");

  const context = fs.readFileSync(contextPath, "utf-8");
  assert.ok(context.includes("customers: false"), "AdminSidebarContext must track customers group state");
});

test("Customer List Page - Scope and Feature Coverage", () => {
  const content = fs.readFileSync(listPagePath, "utf-8");

  // Search and debounce
  assert.ok(content.includes("Search by customer name or phone"), "Must have search input with placeholder");
  assert.ok(content.includes("searchTerm"), "Must manage search term state");

  // Server-side pagination
  assert.ok(content.includes("totalPages"), "Must handle server-side totalPages");
  assert.ok(content.includes("meta.page"), "Must display and manage current page");
  assert.ok(content.includes("limit"), "Must support rows per page limit selection");
  assert.ok(content.includes("ChevronLeft") && content.includes("ChevronRight"), "Must render pagination chevron controls");

  // Table Columns
  assert.ok(content.includes("Customer"), "Must have Customer column");
  assert.ok(content.includes("Phone"), "Must have Phone column");
  assert.ok(content.includes("Completed Visits"), "Must display Completed Visits count");
  assert.ok(content.includes("Last Completed Visit"), "Must display Last Completed Visit info");
  assert.ok(content.includes("Latest Booking"), "Must display Latest Booking info");
  assert.ok(content.includes("Profile Created"), "Must display Profile Creation date");
  assert.ok(content.includes("/admin/customers/"), "Must link to customer detail view");

  // States: loading, empty, error
  assert.ok(content.includes("animate-pulse"), "Must provide loading skeleton state");
  assert.ok(content.includes("No customers found"), "Must provide empty state");
  assert.ok(content.includes("Error Loading Customers"), "Must handle error state");

  // Phase 6B: URL Synchronization
  assert.ok(content.includes("useSearchParams"), "Must read URL search parameters");
  assert.ok(content.includes("useRouter") && content.includes("usePathname"), "Must use router and pathname for URL updates");
  assert.ok(content.includes("updateUrl"), "Must provide updateUrl helper to synchronize URL state");

  // Phase 6B: Page reset on search or limit change
  assert.ok(content.includes("handleLimitChange"), "Must have limit change handler resetting page to 1");
  assert.ok(content.includes("handleClearSearch"), "Must have clear search handler resetting page to 1");

  // Phase 6B: Request sequence guard for race protection
  assert.ok(content.includes("reqSeq"), "Must use request sequence counter to prevent race condition overwrites");

  // Phase 6B: Directory-wide KPI cards from API summary
  assert.ok(content.includes("summary.totalCustomers"), "Must use summary.totalCustomers for Total Customers KPI card");
  assert.ok(content.includes("summary.returningCount"), "Must use summary.returningCount for Returning Clients KPI card");
  assert.ok(content.includes("summary.newCount"), "Must use summary.newCount for New Profiles KPI card");

  // Phase 6B: Pagination footer visibility for one-page results
  assert.ok(content.includes("meta.total > 0"), "Must keep pagination footer visible whenever results exist");

  // Scope restrictions: No hard-delete or SMS
  assert.ok(!content.includes("deleteCustomer"), "Must NOT have delete customer action");
  assert.ok(!content.includes("sendSms") && !content.includes("smsMarketing"), "Must NOT send SMS or marketing campaigns");
});

test("Customer Detail Page - Profile, Activity Summary, History, and Authorized Editing", () => {
  const content = fs.readFileSync(detailPagePath, "utf-8");

  // Breadcrumb navigation
  assert.ok(content.includes("Back to Customer Directory"), "Must have back link to directory");

  // Contact Information
  assert.ok(content.includes("Full Name"), "Must display Full Name");
  assert.ok(content.includes("Phone Number"), "Must display Phone Number");
  assert.ok(content.includes("Email Address"), "Must display Email Address");
  assert.ok(content.includes("Profile Created"), "Must display Profile Created timestamp");
  assert.ok(content.includes("Customer ID"), "Must display Customer ID");

  // Activity Summary Metrics
  assert.ok(content.includes("Completed Visits"), "Must calculate and display Completed Visits");
  assert.ok(content.includes("Total Bookings"), "Must calculate and display Total Bookings");
  assert.ok(content.includes("Upcoming Bookings"), "Must calculate and display Upcoming Bookings");
  assert.ok(content.includes("Total Spend"), "Must calculate and display Total Spend");
  assert.ok(content.includes("First Visit"), "Must display First Visit date");

  // Booking and Check-in History Tabs
  assert.ok(content.includes("Booking History"), "Must have Booking History tab");
  assert.ok(content.includes("Check-in History"), "Must have Check-in History tab");
  assert.ok(content.includes("servicesSummary"), "Must display service snapshots");
  assert.ok(content.includes("getStatusBadge"), "Must display status badges");
  assert.ok(content.includes("getSourceBadge"), "Must display Online vs Walk-in source badges");

  // Authorized Editing and Conflict Handling
  assert.ok(content.includes("Edit Customer Profile"), "Must provide edit profile modal");
  assert.ok(content.includes("handleSaveEdit"), "Must have safe edit submit handler");
  assert.ok(content.includes("409"), "Must handle duplicate phone conflict (409) with helpful message");
  assert.ok(content.includes("cleanDigits.length < 10"), "Must validate phone number length before sending");

  // Scope restrictions: No hard delete or destructive operations
  assert.ok(!content.includes("DELETE"), "Must NOT have HTTP DELETE call for customers");
  assert.ok(!content.includes("deleteCustomer"), "Must NOT provide customer deletion");
});

test("Customer Detail Page - Independent Server-side Pagination & Reward Claims", () => {
  const content = fs.readFileSync(detailPagePath, "utf-8");

  // Three history tabs with true total counts from metadata
  assert.ok(content.includes("Booking History"), "Must render Booking History tab");
  assert.ok(content.includes("Check-in History"), "Must render Check-in History tab");
  assert.ok(content.includes("Reward Claims"), "Must render Reward Claims tab");
  assert.ok(content.includes("bookingHistory.meta.total"), "Must use bookingHistory.meta.total rather than array length");
  assert.ok(content.includes("checkInHistory.meta.total"), "Must use checkInHistory.meta.total rather than array length");
  assert.ok(content.includes("rewardClaims.meta.total"), "Must use rewardClaims.meta.total rather than array length");

  // Independent per-list pagination states
  assert.ok(content.includes("bookingPage") && content.includes("bookingLimit"), "Must track bookingPage and bookingLimit");
  assert.ok(content.includes("checkInPage") && content.includes("checkInLimit"), "Must track checkInPage and checkInLimit");
  assert.ok(content.includes("claimsPage") && content.includes("claimsLimit"), "Must track claimsPage and claimsLimit");

  // Page size change resets only that list to page 1
  assert.ok(content.includes("setBookingPage(1)"), "Must reset booking page to 1 on limit change");
  assert.ok(content.includes("setCheckInPage(1)"), "Must reset check-in page to 1 on limit change");
  assert.ok(content.includes("setClaimsPage(1)"), "Must reset claims page to 1 on limit change");

  // Pagination Footer Controls: Previous/Next, Page X of Y, Rows selector
  assert.ok(content.includes("PaginationFooter"), "Must render PaginationFooter component");
  assert.ok(content.includes("ChevronLeft") && content.includes("ChevronRight"), "Must render chevron buttons for pagination");
  assert.ok(content.includes("Page {meta.page} of {meta.totalPages}"), "Must display Page X of Y");
  assert.ok(content.includes("Rows:"), "Must provide Rows per page selector");

  // Empty and Loading States
  assert.ok(content.includes("No bookings found for this customer"), "Must handle empty bookings state");
  assert.ok(content.includes("No completed check-ins recorded yet"), "Must handle empty check-ins state");
  assert.ok(content.includes("No reward claims recorded for this customer"), "Must handle empty reward claims state");
  assert.ok(content.includes("historyLoading"), "Must manage history loading state");
  assert.ok(content.includes("reqSeq"), "Must use request sequence counter to prevent race condition overwrites");
});

test("Phase 6D - Customer List Live Search Debounce, Clearing, and Browser Navigation Synchronization", () => {
  const content = fs.readFileSync(listPagePath, "utf-8");

  // 1. Debounce implementation
  assert.ok(content.includes("setTimeout"), "Must use setTimeout for search debounce");
  assert.ok(content.includes("350"), "Must use 350ms debounce delay");
  assert.ok(content.includes("clearTimeout"), "Must clear timeout in cleanup to prevent stale timer firing");
  assert.ok(content.includes("searchInput.trim()"), "Must trim search input whitespace");

  // 2. Debounced search commits to searchTerm, resets page to 1, and updates URL
  const debounceBlock = content.slice(
    content.indexOf("Debounce search input (350ms)"),
    content.indexOf("Synchronize component state with URL query parameters"),
  );
  assert.ok(debounceBlock.includes("setSearchTerm(trimmed)"), "Debounce handler must set effective searchTerm");
  assert.ok(debounceBlock.includes("setPage(1)"), "Debounce handler must reset pagination to page 1");
  assert.ok(debounceBlock.includes("updateUrl(1, limit, trimmed)"), "Debounce handler must update URL with trimmed term");

  // 3. Prompt clearing without waiting 350ms
  assert.ok(debounceBlock.includes("if (!trimmed)"), "Must check for empty search input");
  assert.ok(debounceBlock.includes("updateUrl(1, limit, \"\")"), "Prompt clear must clear URL search immediately");
  assert.ok(content.includes("handleClearSearch"), "Must provide handleClearSearch for prompt button clearing");

  // 4. Browser Navigation (Back/Forward) Synchronization
  assert.ok(content.includes("addEventListener(\"popstate\""), "Must listen for popstate events to handle browser Back/Forward navigation");
  assert.ok(content.includes("removeEventListener(\"popstate\""), "Must clean up popstate event listener on unmount");

  const popStateBlock = content.slice(
    content.indexOf("handlePopState = () => {"),
    content.indexOf("window.addEventListener(\"popstate\""),
  );
  assert.ok(popStateBlock.includes("window.location.search"), "popstate handler must read current search params from location");
  assert.ok(popStateBlock.includes("setPage(urlPage)"), "popstate handler must restore page");
  assert.ok(popStateBlock.includes("setLimit(urlLimit)"), "popstate handler must restore limit");
  assert.ok(popStateBlock.includes("setSearchTerm(urlSearch)"), "popstate handler must restore search term");
  assert.ok(popStateBlock.includes("setSearchInput(urlSearch)"), "popstate handler must restore search input field");

  // 5. Safe parameter validation and fallbacks in popstate
  assert.ok(popStateBlock.includes("Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1"), "Must safely fallback invalid page numbers to 1");
  assert.ok(popStateBlock.includes("[10, 20, 50].includes(rawLimit) ? rawLimit : 10"), "Must safely fallback invalid page limits to 10");

  // 6. Request sequence race condition protection
  assert.ok(content.includes("seq === reqSeq.current"), "Must check request sequence counter in both success and error paths");
  assert.ok(content.includes("++reqSeq.current"), "Must increment sequence counter on every initiated request");
});


