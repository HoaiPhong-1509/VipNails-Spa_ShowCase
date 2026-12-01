"use client";

import * as React from "react";
import { fetchApi } from "../../../../lib/api-client";
import { Button } from "../../../../components/ui/Button";
import { Input } from "../../../../components/ui/Input";
import { Select, type SelectOption } from "../../../../components/ui/Select";
import { Alert } from "../../../../components/ui/Alert";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { useSalonTimezone } from "../../../../components/admin/SalonTimezoneContext";
import { ChevronRight, ChevronLeft, X } from "lucide-react";

type DayOfWeek = "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY";

interface BusinessHour {
  dayOfWeek: DayOfWeek;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

interface BusinessSettingsData {
  businessName?: string;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  timezone?: string;
  totalCapacity?: number;
  minAdvanceBookingMinutes?: number;
  maxAdvanceBookingDays?: number;
  globalServiceBufferMinutes?: number;
}

const TIMEZONE_OPTIONS: SelectOption[] = [
  // Việt Nam & Đông Nam Á
  {
    value: "Asia/Ho_Chi_Minh",
    label: "Việt Nam (GMT+7) — Hà Nội, TP. Hồ Chí Minh (Asia/Ho_Chi_Minh)",
  },
  {
    value: "Asia/Bangkok",
    label: "Thái Lan / Đông Dương (GMT+7) — Bangkok (Asia/Bangkok)",
  },
  {
    value: "Asia/Singapore",
    label: "Singapore / Malaysia (GMT+8) — Singapore (Asia/Singapore)",
  },
  // Hoa Kỳ (Vị trí salon: New York - Eastern Time)
  {
    value: "America/New_York",
    label: "Hoa Kỳ: Eastern Time (ET, GMT-5/-4) — New York, New York (America/New_York)",
  },
  {
    value: "America/Chicago",
    label: "Hoa Kỳ: Central Time (CT, GMT-6/-5) — Chicago, Dallas, Houston (America/Chicago)",
  },
  {
    value: "America/Denver",
    label: "Hoa Kỳ: Mountain Time (MT, GMT-7/-6) — Denver (America/Denver)",
  },
  {
    value: "America/Phoenix",
    label: "Hoa Kỳ: Arizona / MST (GMT-7 không đổi giờ mùa hè) — Phoenix (America/Phoenix)",
  },
  {
    value: "America/Los_Angeles",
    label: "Hoa Kỳ: Pacific Time (PT, GMT-8/-7) — Los Angeles, San Francisco (America/Los_Angeles)",
  },
  {
    value: "America/Anchorage",
    label: "Hoa Kỳ: Alaska Time (AKT, GMT-9/-8) — Anchorage (America/Anchorage)",
  },
  {
    value: "Pacific/Honolulu",
    label: "Hoa Kỳ: Hawaii-Aleutian Time (HST, GMT-10) — Honolulu (Pacific/Honolulu)",
  },
  // Canada
  {
    value: "America/Toronto",
    label: "Canada: Eastern Time — Toronto, Montreal (America/Toronto)",
  },
  {
    value: "America/Vancouver",
    label: "Canada: Pacific Time — Vancouver (America/Vancouver)",
  },
  // Châu Á khác
  {
    value: "Asia/Tokyo",
    label: "Nhật Bản: Tokyo (JST, GMT+9) (Asia/Tokyo)",
  },
  {
    value: "Asia/Seoul",
    label: "Hàn Quốc: Seoul (KST, GMT+9) (Asia/Seoul)",
  },
  {
    value: "Australia/Sydney",
    label: "Úc: Australian Eastern Time (AET, Sydney, Melbourne)",
  },
  // Châu Âu
  {
    value: "Europe/London",
    label: "Châu Âu: London (GMT/BST) — Vương quốc Anh (Europe/London)",
  },
  {
    value: "Europe/Paris",
    label: "Châu Âu: Paris, Berlin, Rome (CET/CEST) (Europe/Paris)",
  },
  // Universal
  {
    value: "UTC",
    label: "Giờ Phối hợp Quốc tế (UTC)",
  },
];

const DAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

const DAY_ORDER: DayOfWeek[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

function formatDisplayTime(timeStr: string | null | undefined): string {
  if (!timeStr) return "--:--";
  const [hStr, mStr] = timeStr.split(":");
  const h = parseInt(hStr, 10);
  if (isNaN(h)) return timeStr;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr} ${period}`;
}

type ActiveSection = "info" | "booking" | "hours" | null;
type ActiveField =
  | "name"
  | "timezone"
  | "phone"
  | "email"
  | "website"
  | "location"
  | "capacity"
  | "buffer"
  | "advance"
  | DayOfWeek
  | "all_hours"
  | null;

export default function BusinessSettingsPage() {
  const { setSalonTimezone } = useSalonTimezone();

  const [info, setInfo] = React.useState({
    businessName: "",
    phone: "",
    email: "",
    websiteUrl: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    country: "",
    timezone: "America/New_York",
    totalCapacity: 5,
    minAdvanceBookingMinutes: 120,
    maxAdvanceBookingDays: 30,
    globalServiceBufferMinutes: 10,
  });

  const [hours, setHours] = React.useState<BusinessHour[]>([
    { dayOfWeek: "MONDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "TUESDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "WEDNESDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "THURSDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "FRIDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "SATURDAY", isClosed: false, openTime: "09:00", closeTime: "17:00" },
    { dayOfWeek: "SUNDAY", isClosed: true, openTime: "", closeTime: "" },
  ]);

  const [isLoading, setIsLoading] = React.useState(true);
  const [pageMessage, setPageMessage] = React.useState<{ type: "success" | "error"; text: string } | null>(null);

  // iOS-style Panel Navigation Stack: Section -> Field
  const [activeSection, setActiveSection] = React.useState<ActiveSection>(null);
  const [activeField, setActiveField] = React.useState<ActiveField>(null);

  const [modalError, setModalError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Field drafts for isolated editing
  const [draftName, setDraftName] = React.useState("");
  const [draftTimezone, setDraftTimezone] = React.useState("America/New_York");
  const [draftPhone, setDraftPhone] = React.useState("");
  const [draftEmail, setDraftEmail] = React.useState("");
  const [draftWebsite, setDraftWebsite] = React.useState("");
  const [draftLocation, setDraftLocation] = React.useState({
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    country: "",
  });
  const [draftCapacity, setDraftCapacity] = React.useState(5);
  const [draftBuffer, setDraftBuffer] = React.useState(10);
  const [draftAdvance, setDraftAdvance] = React.useState({
    minAdvanceBookingMinutes: 120,
    maxAdvanceBookingDays: 30,
  });
  const [draftDayHour, setDraftDayHour] = React.useState<{
    dayOfWeek: DayOfWeek;
    isClosed: boolean;
    openTime: string;
    closeTime: string;
  }>({
    dayOfWeek: "MONDAY",
    isClosed: false,
    openTime: "09:00",
    closeTime: "17:00",
  });
  const [draftAllHours, setDraftAllHours] = React.useState<BusinessHour[]>([]);

  // Timezone options
  const timezoneOptions = React.useMemo<SelectOption[]>(() => {
    const tz = draftTimezone || info.timezone;
    if (tz && !TIMEZONE_OPTIONS.some((o) => o.value === tz)) {
      return [
        {
          value: tz,
          label: `${tz} (Custom / Configured)`,
        },
        ...TIMEZONE_OPTIONS,
      ];
    }
    return TIMEZONE_OPTIONS;
  }, [draftTimezone, info.timezone]);

  // Initial load
  React.useEffect(() => {
    let mounted = true;
    Promise.all([
      fetchApi("/api/admin/business-settings").catch(() => null),
      fetchApi("/api/admin/business-settings/hours").catch(() => null),
    ]).then(([settingsData, hoursData]: [unknown, unknown]) => {
      if (!mounted) return;
      if (settingsData && typeof settingsData === "object") {
        const s = settingsData as BusinessSettingsData;
        setInfo((prev) => ({
          ...prev,
          businessName: s.businessName ?? prev.businessName,
          phone: s.phone ?? prev.phone,
          email: s.email ?? prev.email,
          websiteUrl: s.websiteUrl ?? prev.websiteUrl,
          addressLine1: s.addressLine1 ?? prev.addressLine1,
          addressLine2: s.addressLine2 ?? prev.addressLine2,
          city: s.city ?? prev.city,
          state: s.state ?? prev.state,
          postalCode: s.postalCode ?? prev.postalCode,
          country: s.country ?? prev.country,
          timezone: s.timezone ?? prev.timezone,
          totalCapacity: s.totalCapacity ?? prev.totalCapacity,
          minAdvanceBookingMinutes: s.minAdvanceBookingMinutes ?? prev.minAdvanceBookingMinutes,
          maxAdvanceBookingDays: s.maxAdvanceBookingDays ?? prev.maxAdvanceBookingDays,
          globalServiceBufferMinutes: s.globalServiceBufferMinutes ?? prev.globalServiceBufferMinutes,
        }));
      }
      if (hoursData && Array.isArray(hoursData) && hoursData.length > 0) {
        const safeHours = (hoursData as BusinessHour[]).map((h) => ({
          ...h,
          openTime: h.openTime || "",
          closeTime: h.closeTime || "",
        }));
        setHours(safeHours);
      }
      setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Escape key closes modal / navigates back
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        if (activeField !== null) {
          setActiveField(null);
        } else if (activeSection !== null) {
          setActiveSection(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeSection, activeField, isSubmitting]);

  // Open section panel
  const openSectionPanel = (section: ActiveSection) => {
    setActiveField(null);
    setModalError(null);
    setActiveSection(section);
  };

  // Close panel entirely
  const closePanel = () => {
    if (isSubmitting) return;
    setActiveField(null);
    setActiveSection(null);
    setModalError(null);
  };

  // Open field editor (Drill-down to Level 2)
  const openFieldEditor = (field: ActiveField) => {
    setModalError(null);
    if (field === "name") setDraftName(info.businessName || "");
    if (field === "timezone") setDraftTimezone(info.timezone || "America/New_York");
    if (field === "phone") setDraftPhone(info.phone || "");
    if (field === "email") setDraftEmail(info.email || "");
    if (field === "website") setDraftWebsite(info.websiteUrl || "");
    if (field === "location") {
      setDraftLocation({
        addressLine1: info.addressLine1 || "",
        addressLine2: info.addressLine2 || "",
        city: info.city || "",
        state: info.state || "",
        postalCode: info.postalCode || "",
        country: info.country || "",
      });
    }
    if (field === "capacity") setDraftCapacity(info.totalCapacity ?? 5);
    if (field === "buffer") setDraftBuffer(info.globalServiceBufferMinutes ?? 10);
    if (field === "advance") {
      setDraftAdvance({
        minAdvanceBookingMinutes: info.minAdvanceBookingMinutes ?? 120,
        maxAdvanceBookingDays: info.maxAdvanceBookingDays ?? 30,
      });
    }
    if (field === "all_hours") {
      const ordered = DAY_ORDER.map((d) => {
        const found = hours.find((h) => h.dayOfWeek === d);
        return found
          ? { ...found }
          : { dayOfWeek: d, isClosed: false, openTime: "09:00", closeTime: "17:00" };
      });
      setDraftAllHours(ordered);
    } else if (
      field === "MONDAY" ||
      field === "TUESDAY" ||
      field === "WEDNESDAY" ||
      field === "THURSDAY" ||
      field === "FRIDAY" ||
      field === "SATURDAY" ||
      field === "SUNDAY"
    ) {
      const found = hours.find((h) => h.dayOfWeek === field);
      setDraftDayHour({
        dayOfWeek: field,
        isClosed: found ? found.isClosed : false,
        openTime: found?.openTime || "09:00",
        closeTime: found?.closeTime || "17:00",
      });
    }
    setActiveField(field);
  };

  // Generic patch settings
  const saveSettings = async (payload: Partial<BusinessSettingsData>, successMessage: string) => {
    setIsSubmitting(true);
    setModalError(null);
    try {
      const data = await fetchApi("/api/admin/business-settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const updated = data as typeof info;
      setInfo((prev) => ({ ...prev, ...updated }));
      if (updated.timezone) {
        setSalonTimezone(updated.timezone);
      }
      setActiveField(null); // return to Level 1 list
      setPageMessage({ type: "success", text: successMessage });
    } catch (err: unknown) {
      setModalError((err as Error).message || "Failed to update settings.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit handlers for each field
  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ businessName: draftName.trim() }, "Salon name updated successfully.");
  };

  const handleSaveTimezone = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ timezone: draftTimezone }, "Salon timezone updated successfully.");
  };

  const handleSavePhone = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ phone: draftPhone.trim() || undefined }, "Phone number updated successfully.");
  };

  const handleSaveEmail = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ email: draftEmail.trim() || undefined }, "Email address updated successfully.");
  };

  const handleSaveWebsite = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ websiteUrl: draftWebsite.trim() || undefined }, "Website URL updated successfully.");
  };

  const handleSaveLocation = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(
      {
        addressLine1: draftLocation.addressLine1.trim() || undefined,
        addressLine2: draftLocation.addressLine2.trim() || undefined,
        city: draftLocation.city.trim() || undefined,
        state: draftLocation.state.trim() || undefined,
        postalCode: draftLocation.postalCode.trim() || undefined,
        country: draftLocation.country.trim() || undefined,
      },
      "Salon location updated successfully."
    );
  };

  const handleSaveCapacity = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(
      { totalCapacity: Math.max(1, Number(draftCapacity) || 1) },
      "Staff capacity updated successfully."
    );
  };

  const handleSaveBuffer = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(
      { globalServiceBufferMinutes: Math.max(0, Number(draftBuffer) || 0) },
      "Service buffer updated successfully."
    );
  };

  const handleSaveAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(
      {
        minAdvanceBookingMinutes: Math.max(0, Number(draftAdvance.minAdvanceBookingMinutes) || 0),
        maxAdvanceBookingDays: Math.max(1, Number(draftAdvance.maxAdvanceBookingDays) || 1),
      },
      "Advance booking window updated successfully."
    );
  };

  // Save single day hours
  const handleSaveDayHours = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError(null);
    try {
      const updatedHours = hours.map((h) => {
        if (h.dayOfWeek === draftDayHour.dayOfWeek) {
          return {
            dayOfWeek: h.dayOfWeek,
            isClosed: draftDayHour.isClosed,
            openTime: draftDayHour.isClosed ? null : draftDayHour.openTime || null,
            closeTime: draftDayHour.isClosed ? null : draftDayHour.closeTime || null,
          };
        }
        return {
          dayOfWeek: h.dayOfWeek,
          isClosed: h.isClosed,
          openTime: h.isClosed ? null : h.openTime || null,
          closeTime: h.isClosed ? null : h.closeTime || null,
        };
      });

      const data = await fetchApi("/api/admin/business-settings/hours", {
        method: "PATCH",
        body: JSON.stringify({ hours: updatedHours }),
      });
      if (data && Array.isArray(data)) {
        setHours(
          (data as BusinessHour[]).map((h) => ({
            ...h,
            openTime: h.openTime || "",
            closeTime: h.closeTime || "",
          }))
        );
      }
      setActiveField(null);
      setPageMessage({
        type: "success",
        text: `Hours for ${DAY_LABELS[draftDayHour.dayOfWeek]} updated successfully.`,
      });
    } catch (err: unknown) {
      setModalError((err as Error).message || "Failed to update hours.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Save all hours
  const handleSaveAllHours = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError(null);
    try {
      const payload = draftAllHours.map((h) => ({
        dayOfWeek: h.dayOfWeek,
        isClosed: h.isClosed,
        openTime: h.isClosed ? null : h.openTime || null,
        closeTime: h.isClosed ? null : h.closeTime || null,
      }));

      const data = await fetchApi("/api/admin/business-settings/hours", {
        method: "PATCH",
        body: JSON.stringify({ hours: payload }),
      });
      if (data && Array.isArray(data)) {
        setHours(
          (data as BusinessHour[]).map((h) => ({
            ...h,
            openTime: h.openTime || "",
            closeTime: h.closeTime || "",
          }))
        );
      }
      setActiveField(null);
      setPageMessage({ type: "success", text: "Operating hours updated successfully." });
    } catch (err: unknown) {
      setModalError((err as Error).message || "Failed to update hours.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helpers
  const formattedAddress = React.useMemo(() => {
    const parts = [
      info.addressLine1,
      info.addressLine2,
      [info.city, info.state, info.postalCode].filter(Boolean).join(" "),
      info.country,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : null;
  }, [info]);

  const currentTimezoneLabel = React.useMemo<string>(() => {
    const found = TIMEZONE_OPTIONS.find((o) => o.value === info.timezone);
    if (found && typeof found.label === "string") {
      return found.label;
    }
    return info.timezone || "America/New_York";
  }, [info.timezone]);

  const sortedHours = React.useMemo(() => {
    return [...hours].sort(
      (a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek)
    );
  }, [hours]);

  if (isLoading) {
    return <div className="p-8 text-sm font-medium text-slate-500">Loading settings...</div>;
  }

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Configuration"
        title="Business Settings"
      />

      {pageMessage && (
        <Alert
          type={pageMessage.type}
          message={pageMessage.text}
          onClose={() => setPageMessage(null)}
          className="mb-2"
        />
      )}

      {/* =========================================================================
          LEVEL 0: ONLY 3 MAIN CARDS DISPLAYED INITIALLY
          ========================================================================= */}

      {/* Card 1: Business Information */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all">
        <button
          type="button"
          onClick={() => openSectionPanel("info")}
          className="w-full flex items-center justify-between transition-colors text-left group cursor-pointer"
        >
          <h3 className="text-base font-semibold text-slate-900">
            Business Information
          </h3>
          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 group-hover:bg-slate-200 transition-colors shrink-0">
            <ChevronRight className="h-4 w-4 stroke-[1.8]" />
          </div>
        </button>
      </div>

      {/* Card 2: Booking & Capacity Configuration */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all">
        <button
          type="button"
          onClick={() => openSectionPanel("booking")}
          className="w-full flex items-center justify-between transition-colors text-left group cursor-pointer"
        >
          <h3 className="text-base font-semibold text-slate-900">
            Booking & Capacity Configuration
          </h3>
          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 group-hover:bg-slate-200 transition-colors shrink-0">
            <ChevronRight className="h-4 w-4 stroke-[1.8]" />
          </div>
        </button>
      </div>

      {/* Card 3: Operating Hours */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all">
        <button
          type="button"
          onClick={() => openSectionPanel("hours")}
          className="w-full flex items-center justify-between transition-colors text-left group cursor-pointer"
        >
          <h3 className="text-base font-semibold text-slate-900">
            Operating Hours
          </h3>
          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 group-hover:bg-slate-200 transition-colors shrink-0">
            <ChevronRight className="h-4 w-4 stroke-[1.8]" />
          </div>
        </button>
      </div>

      {/* =========================================================================
          CENTERED MODAL PANEL (iOS Drill-down Stack: Section List -> Field Edit)
          ========================================================================= */}
      {activeSection !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="section-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) closePanel();
          }}
        >
          <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Header: Dynamic based on Level 1 (List) vs Level 2 (Edit) */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              {activeField === null ? (
                // Level 1: Category title
                <div className="min-w-0 pr-2">
                  <span className="text-2xs font-medium text-slate-500 block">
                    {activeSection === "info" && "Identity & Contact"}
                    {activeSection === "booking" && "Scheduling Rules"}
                    {activeSection === "hours" && "Business Hours"}
                  </span>
                  <h3 id="section-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {activeSection === "info" && "Business Information"}
                    {activeSection === "booking" && "Booking & Capacity Configuration"}
                    {activeSection === "hours" && "Operating Hours"}
                  </h3>
                </div>
              ) : (
                // Level 2: Back button + Field edit title
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSubmitting) setActiveField(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4 stroke-[2]" />
                    <span>Back</span>
                  </button>
                  <div className="h-4 w-px bg-slate-200 shrink-0" />
                  <h3 id="section-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {activeField === "name" && "Edit Salon Name"}
                    {activeField === "timezone" && "Edit Salon Timezone"}
                    {activeField === "phone" && "Edit Phone Number"}
                    {activeField === "email" && "Edit Email Address"}
                    {activeField === "website" && "Edit Website URL"}
                    {activeField === "location" && "Edit Salon Location"}
                    {activeField === "capacity" && "Edit Staff Capacity"}
                    {activeField === "buffer" && "Edit Service Buffer"}
                    {activeField === "advance" && "Edit Advance Booking Window"}
                    {activeField === "all_hours" && "Edit All Operating Hours"}
                    {typeof activeField === "string" &&
                      DAY_ORDER.includes(activeField as DayOfWeek) &&
                      `Edit Hours: ${DAY_LABELS[activeField as DayOfWeek]}`}
                  </h3>
                </div>
              )}

              {/* Close Button */}
              <button
                type="button"
                onClick={closePanel}
                disabled={isSubmitting}
                aria-label="Close dialog"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Level 1 (iOS Settings List) OR Level 2 (Field Editor) */}
            <div className="flex-1 overflow-y-auto">
              {/* ===================================================================
                  LEVEL 1: iOS SETTINGS LIST VIEW (When activeField === null)
                  =================================================================== */}
              {activeField === null && (
                <div>
                  {/* Section 1: Business Information List */}
                  {activeSection === "info" && (
                    <div className="divide-y divide-slate-100">
                      {/* Salon Name */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("name")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Salon Name</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block truncate">
                            {info.businessName || <span className="text-slate-400 font-normal italic">Tap to set</span>}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Salon Timezone */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("timezone")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Salon Timezone</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block truncate">
                            {currentTimezoneLabel.includes("—")
                              ? currentTimezoneLabel.split("—")[0].trim()
                              : currentTimezoneLabel}
                          </span>
                          <span className="text-2xs text-slate-400 font-mono mt-0.5 block">
                            {info.timezone || "America/New_York"}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Phone Number */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("phone")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Phone Number</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block truncate">
                            {info.phone || <span className="text-slate-400 font-normal italic">Tap to set</span>}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Email Address */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("email")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Email Address</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block truncate">
                            {info.email || <span className="text-slate-400 font-normal italic">Tap to set</span>}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Website URL */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("website")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Website URL</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block truncate">
                            {info.websiteUrl || <span className="text-slate-400 font-normal italic">Tap to set</span>}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Salon Location */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("location")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Salon Location (Address)</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block">
                            {formattedAddress || <span className="text-slate-400 font-normal italic">Tap to set address</span>}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>
                    </div>
                  )}

                  {/* Section 2: Booking & Capacity List */}
                  {activeSection === "booking" && (
                    <div className="divide-y divide-slate-100">
                      {/* Staff Capacity */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("capacity")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Staff Capacity</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block">
                            {info.totalCapacity || 5} concurrent appointments
                          </span>
                          <span className="text-2xs text-slate-400 mt-0.5 block">
                            Max parallel bookings allowed across staff stations
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Service Buffer */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("buffer")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Service Buffer</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block">
                            {info.globalServiceBufferMinutes ?? 10} minutes
                          </span>
                          <span className="text-2xs text-slate-400 mt-0.5 block">
                            Turnaround time between back-to-back bookings
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      {/* Advance Booking Window */}
                      <button
                        type="button"
                        onClick={() => openFieldEditor("advance")}
                        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="text-xs font-medium text-slate-500 block">Advance Booking Window</span>
                          <span className="text-sm font-semibold text-slate-900 mt-0.5 block">
                            {info.minAdvanceBookingMinutes ?? 120}m min notice — {info.maxAdvanceBookingDays || 30} days forward
                          </span>
                          <span className="text-2xs text-slate-400 mt-0.5 block">
                            Earliest notice and maximum advance reservation window
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>
                    </div>
                  )}

                  {/* Section 3: Operating Hours List */}
                  {activeSection === "hours" && (
                    <div>
                      <div className="p-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                        <span className="text-2xs font-semibold text-slate-500 uppercase tracking-wider">
                          Weekly Schedule
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openFieldEditor("all_hours")}
                          className="text-xs"
                        >
                          Edit All 7 Days
                        </Button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {sortedHours.map((hour) => {
                          const isToday =
                            new Date().toLocaleDateString("en-US", { weekday: "long" }).toUpperCase() ===
                            hour.dayOfWeek;

                          return (
                            <button
                              key={hour.dayOfWeek}
                              type="button"
                              onClick={() => openFieldEditor(hour.dayOfWeek)}
                              className={`w-full flex items-center justify-between px-5 py-3 hover:bg-slate-50/80 transition-colors text-left group cursor-pointer ${
                                isToday ? "bg-blue-50/30" : ""
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-xs sm:text-sm font-semibold text-slate-900">
                                  {DAY_LABELS[hour.dayOfWeek] || hour.dayOfWeek}
                                </span>
                                {isToday && (
                                  <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider bg-blue-100/70 px-1.5 py-0.5 rounded">
                                    Today
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                {hour.isClosed ? (
                                  <span className="text-xs font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">
                                    Closed
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2.5 py-0.5 rounded-md">
                                    {formatDisplayTime(hour.openTime)} – {formatDisplayTime(hour.closeTime)}
                                  </span>
                                )}
                                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Level 1 Footer: Done button */}
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
                    <Button type="button" variant="secondary" onClick={closePanel}>
                      Done
                    </Button>
                  </div>
                </div>
              )}

              {/* ===================================================================
                  LEVEL 2: FIELD EDITORS (Drill-down edit view)
                  =================================================================== */}

              {/* 1. Edit Salon Name */}
              {activeField === "name" && (
                <form onSubmit={handleSaveName} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Salon / Business Name"
                      required
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="e.g. Vip Nails & Spa"
                      autoFocus
                    />
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Name
                    </Button>
                  </div>
                </form>
              )}

              {/* 2. Edit Salon Timezone */}
              {activeField === "timezone" && (
                <form onSubmit={handleSaveTimezone} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Select
                      label="Salon Timezone *"
                      name="timezone"
                      required
                      value={draftTimezone}
                      options={timezoneOptions}
                      onValueChange={(val) => setDraftTimezone(val)}
                      placeholder="Select salon timezone"
                    />
                    <p className="text-2xs text-slate-400">
                      All appointments, daily check-in workflows, and automated cron operations synchronize with this business timezone.
                    </p>
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Timezone
                    </Button>
                  </div>
                </form>
              )}

              {/* 3. Edit Phone Number */}
              {activeField === "phone" && (
                <form onSubmit={handleSavePhone} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Phone Number"
                      value={draftPhone}
                      onChange={(e) => setDraftPhone(e.target.value)}
                      placeholder="e.g. (919) 555-0123"
                      autoFocus
                    />
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Phone
                    </Button>
                  </div>
                </form>
              )}

              {/* 4. Edit Email Address */}
              {activeField === "email" && (
                <form onSubmit={handleSaveEmail} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Email Address"
                      type="email"
                      value={draftEmail}
                      onChange={(e) => setDraftEmail(e.target.value)}
                      placeholder="e.g. contact@example.com"
                      autoFocus
                    />
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Email
                    </Button>
                  </div>
                </form>
              )}

              {/* 5. Edit Website URL */}
              {activeField === "website" && (
                <form onSubmit={handleSaveWebsite} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Website URL"
                      type="url"
                      value={draftWebsite}
                      onChange={(e) => setDraftWebsite(e.target.value)}
                      placeholder="https://example.com"
                      autoFocus
                    />
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Website
                    </Button>
                  </div>
                </form>
              )}

              {/* 6. Edit Salon Location */}
              {activeField === "location" && (
                <form onSubmit={handleSaveLocation} className="flex flex-col">
                  <div className="p-5 space-y-3.5">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Address Line 1"
                      value={draftLocation.addressLine1}
                      onChange={(e) =>
                        setDraftLocation((prev) => ({ ...prev, addressLine1: e.target.value }))
                      }
                      placeholder="Street address or P.O. Box"
                      autoFocus
                    />
                    <Input
                      label="Address Line 2 (Optional)"
                      value={draftLocation.addressLine2}
                      onChange={(e) =>
                        setDraftLocation((prev) => ({ ...prev, addressLine2: e.target.value }))
                      }
                      placeholder="Suite, Unit, Building, Floor..."
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="City"
                        value={draftLocation.city}
                        onChange={(e) =>
                          setDraftLocation((prev) => ({ ...prev, city: e.target.value }))
                        }
                        placeholder="e.g. Raleigh"
                      />
                      <Input
                        label="State / Province"
                        value={draftLocation.state}
                        onChange={(e) =>
                          setDraftLocation((prev) => ({ ...prev, state: e.target.value }))
                        }
                        placeholder="e.g. NC"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="Postal Code"
                        value={draftLocation.postalCode}
                        onChange={(e) =>
                          setDraftLocation((prev) => ({ ...prev, postalCode: e.target.value }))
                        }
                        placeholder="e.g. 27601"
                      />
                      <Input
                        label="Country"
                        value={draftLocation.country}
                        onChange={(e) =>
                          setDraftLocation((prev) => ({ ...prev, country: e.target.value }))
                        }
                        placeholder="e.g. United States"
                      />
                    </div>
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Address
                    </Button>
                  </div>
                </form>
              )}

              {/* 7. Edit Staff Capacity */}
              {activeField === "capacity" && (
                <form onSubmit={handleSaveCapacity} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Staff Capacity (Max concurrent bookings)"
                      type="number"
                      min={1}
                      required
                      value={draftCapacity}
                      onChange={(e) => setDraftCapacity(Math.max(1, Number(e.target.value) || 1))}
                      autoFocus
                    />
                    <p className="text-2xs text-slate-400">
                      Controls the maximum simultaneous appointments permitted across all staff stations.
                    </p>
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Capacity
                    </Button>
                  </div>
                </form>
              )}

              {/* 8. Edit Service Buffer */}
              {activeField === "buffer" && (
                <form onSubmit={handleSaveBuffer} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Global Service Buffer (Minutes)"
                      type="number"
                      min={0}
                      required
                      value={draftBuffer}
                      onChange={(e) => setDraftBuffer(Math.max(0, Number(e.target.value) || 0))}
                      autoFocus
                    />
                    <p className="text-2xs text-slate-400">
                      Automatic turnaround buffer added after each booking for station sanitation and preparation.
                    </p>
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Buffer
                    </Button>
                  </div>
                </form>
              )}

              {/* 9. Edit Advance Booking Window */}
              {activeField === "advance" && (
                <form onSubmit={handleSaveAdvance} className="flex flex-col">
                  <div className="p-5 space-y-4">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <Input
                      label="Min Advance Booking (Minutes)"
                      type="number"
                      min={0}
                      required
                      value={draftAdvance.minAdvanceBookingMinutes}
                      onChange={(e) =>
                        setDraftAdvance((prev) => ({
                          ...prev,
                          minAdvanceBookingMinutes: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      autoFocus
                    />
                    <Input
                      label="Max Advance Booking (Days)"
                      type="number"
                      min={1}
                      required
                      value={draftAdvance.maxAdvanceBookingDays}
                      onChange={(e) =>
                        setDraftAdvance((prev) => ({
                          ...prev,
                          maxAdvanceBookingDays: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save Window
                    </Button>
                  </div>
                </form>
              )}

              {/* 10. Edit Single Day Operating Hours */}
              {typeof activeField === "string" &&
                DAY_ORDER.includes(activeField as DayOfWeek) && (
                  <form onSubmit={handleSaveDayHours} className="flex flex-col">
                    <div className="p-5 space-y-4">
                      {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-slate-900">
                            {DAY_LABELS[draftDayHour.dayOfWeek]}
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="closed-toggle"
                              checked={draftDayHour.isClosed}
                              onChange={(e) =>
                                setDraftDayHour((prev) => ({ ...prev, isClosed: e.target.checked }))
                              }
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                            />
                            <label
                              htmlFor="closed-toggle"
                              className="text-xs font-medium text-slate-700 cursor-pointer select-none"
                            >
                              Closed all day
                            </label>
                          </div>
                        </div>

                        {!draftDayHour.isClosed && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/60">
                            <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">
                                Open Time
                              </label>
                              <input
                                type="time"
                                value={draftDayHour.openTime}
                                onChange={(e) =>
                                  setDraftDayHour((prev) => ({ ...prev, openTime: e.target.value }))
                                }
                                required
                                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">
                                Close Time
                              </label>
                              <input
                                type="time"
                                value={draftDayHour.closeTime}
                                onChange={(e) =>
                                  setDraftDayHour((prev) => ({ ...prev, closeTime: e.target.value }))
                                }
                                required
                                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                      <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" isLoading={isSubmitting}>
                        Save Hours
                      </Button>
                    </div>
                  </form>
                )}

              {/* 11. Edit All Operating Hours at Once */}
              {activeField === "all_hours" && (
                <form onSubmit={handleSaveAllHours} className="flex flex-col">
                  <div className="p-5 space-y-3">
                    {modalError && <Alert type="error" message={modalError} className="mb-2" />}
                    <div className="space-y-2">
                      {draftAllHours.map((hour, index) => (
                        <div
                          key={hour.dayOfWeek}
                          className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-200/70"
                        >
                          <div className="w-28 font-semibold text-slate-900 text-xs sm:text-sm">
                            {DAY_LABELS[hour.dayOfWeek] || hour.dayOfWeek}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id={`all-closed-${hour.dayOfWeek}`}
                              checked={hour.isClosed}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setDraftAllHours((prev) => {
                                  const next = [...prev];
                                  next[index] = { ...next[index], isClosed: checked };
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                            />
                            <label
                              htmlFor={`all-closed-${hour.dayOfWeek}`}
                              className="text-xs font-medium text-slate-600 cursor-pointer select-none"
                            >
                              Closed
                            </label>
                          </div>
                          {!hour.isClosed ? (
                            <div className="flex items-center gap-2 sm:ml-auto">
                              <input
                                type="time"
                                value={hour.openTime || ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftAllHours((prev) => {
                                    const next = [...prev];
                                    next[index] = { ...next[index], openTime: val };
                                    return next;
                                  });
                                }}
                                required={!hour.isClosed}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs"
                              />
                              <span className="text-2xs font-medium text-slate-400">to</span>
                              <input
                                type="time"
                                value={hour.closeTime || ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftAllHours((prev) => {
                                    const next = [...prev];
                                    next[index] = { ...next[index], closeTime: val };
                                    return next;
                                  });
                                }}
                                required={!hour.isClosed}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs"
                              />
                            </div>
                          ) : (
                            <div className="text-xs font-medium text-slate-400 sm:ml-auto italic">
                              Salon Closed
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={() => setActiveField(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                      Save All Hours
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
