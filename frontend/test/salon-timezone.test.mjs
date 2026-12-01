import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatInTimeZone } from "date-fns-tz";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("Salon Timezone & System-wide Alignment", () => {
  const businessSettingsPath = path.resolve(
    __dirname,
    "../app/admin/(dashboard)/business-settings/page.tsx"
  );
  const salonTimezoneContextPath = path.resolve(
    __dirname,
    "../components/admin/SalonTimezoneContext.tsx"
  );
  const adminLayoutPath = path.resolve(
    __dirname,
    "../components/admin/AdminLayoutShell.tsx"
  );
  const appointmentsPath = path.resolve(
    __dirname,
    "../app/admin/(dashboard)/appointments/page.tsx"
  );
  const checkinPath = path.resolve(
    __dirname,
    "../app/admin/(dashboard)/check-in/page.tsx"
  );

  it("1. Verifies business-settings includes Vietnam timezone as the first option", () => {
    assert.ok(fs.existsSync(businessSettingsPath), "business-settings/page.tsx must exist");
    const content = fs.readFileSync(businessSettingsPath, "utf-8");

    assert.ok(
      content.includes('value: "Asia/Ho_Chi_Minh"'),
      "Must include Asia/Ho_Chi_Minh timezone option"
    );
    assert.ok(
      content.includes("Việt Nam (GMT+7)"),
      "Must have clear Vietnamese label for Vietnam timezone"
    );

    // Verify Asia/Ho_Chi_Minh appears as the very first timezone option in TIMEZONE_OPTIONS
    const timezoneOptionsIndex = content.indexOf("const TIMEZONE_OPTIONS");
    assert.ok(timezoneOptionsIndex !== -1, "Must declare TIMEZONE_OPTIONS");
    const firstOptionIndex = content.indexOf('value: "Asia/Ho_Chi_Minh"', timezoneOptionsIndex);
    const nyOptionIndex = content.indexOf('value: "America/New_York"', timezoneOptionsIndex);

    assert.ok(
      firstOptionIndex < nyOptionIndex,
      "Vietnam timezone (Asia/Ho_Chi_Minh) must appear before US options as top priority"
    );
  });

  it("2. Verifies SalonTimezoneContext exists and provides centralized timezone hooks", () => {
    assert.ok(fs.existsSync(salonTimezoneContextPath), "SalonTimezoneContext.tsx must exist");
    const content = fs.readFileSync(salonTimezoneContextPath, "utf-8");

    assert.ok(content.includes("export function SalonTimezoneProvider"), "Must export SalonTimezoneProvider");
    assert.ok(content.includes("export function useSalonTimezone"), "Must export useSalonTimezone");
    assert.ok(content.includes("DEFAULT_SALON_TIMEZONE"), "Must declare DEFAULT_SALON_TIMEZONE");
    assert.ok(content.includes("vip-salon-timezone-updated"), "Must support cross-component timezone update event");
  });

  it("3. Verifies AdminLayoutShell integrates SalonTimezoneProvider", () => {
    assert.ok(fs.existsSync(adminLayoutPath), "AdminLayoutShell.tsx must exist");
    const content = fs.readFileSync(adminLayoutPath, "utf-8");

    assert.ok(
      content.includes("<SalonTimezoneProvider>"),
      "AdminLayoutShell must wrap all admin pages with SalonTimezoneProvider"
    );
  });

  it("4. Verifies appointments page uses dynamic timezone from context and has no hardcoded SALON_TIMEZONE", () => {
    assert.ok(fs.existsSync(appointmentsPath), "appointments/page.tsx must exist");
    const content = fs.readFileSync(appointmentsPath, "utf-8");

    assert.ok(
      content.includes("useSalonTimezone()"),
      "appointments/page.tsx must use useSalonTimezone()"
    );
    assert.ok(
      !content.includes('const SALON_TIMEZONE = "America/New_York";'),
      "appointments/page.tsx must not have hardcoded SALON_TIMEZONE"
    );
    assert.ok(
      content.includes("timezone={timezone}"),
      "AppointmentCalendarView must receive dynamic timezone"
    );
  });

  it("5. Verifies check-in page uses dynamic timezone and does not use startOfToday()", () => {
    assert.ok(fs.existsSync(checkinPath), "check-in/page.tsx must exist");
    const content = fs.readFileSync(checkinPath, "utf-8");

    assert.ok(
      content.includes("useSalonTimezone()"),
      "check-in/page.tsx must use useSalonTimezone()"
    );
    assert.ok(
      !content.includes("startOfToday()"),
      "check-in/page.tsx must not use startOfToday() from browser device time"
    );
  });

  it("6. Verifies deterministic timezone date formatting behavior independent of machine locale", () => {
    // 2026-11-17T17:00:00.000Z
    // In UTC-5 (America/New_York EST): 2026-11-17 12:00 PM (noon)
    // In UTC+7 (Asia/Ho_Chi_Minh): 2026-11-18 00:00 AM (midnight next day)
    const testUtcDate = new Date("2026-11-17T17:00:00.000Z");

    const nyDateStr = formatInTimeZone(testUtcDate, "America/New_York", "yyyy-MM-dd");
    const nyTimeStr = formatInTimeZone(testUtcDate, "America/New_York", "h:mm a");
    assert.equal(nyDateStr, "2026-11-17", "New York date must be Nov 17");
    assert.equal(nyTimeStr, "12:00 PM", "New York time must be 12:00 PM");

    const vnDateStr = formatInTimeZone(testUtcDate, "Asia/Ho_Chi_Minh", "yyyy-MM-dd");
    const vnTimeStr = formatInTimeZone(testUtcDate, "Asia/Ho_Chi_Minh", "h:mm a");
    assert.equal(vnDateStr, "2026-11-18", "Vietnam date must be Nov 18");
    assert.equal(vnTimeStr, "12:00 AM", "Vietnam time must be 12:00 AM");
  });
});

