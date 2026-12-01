'use client';

import React, { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api-client';
import { MonitorSmartphone, Trash2, KeyRound, Copy, Check, ShieldAlert, Search, X, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { TableColumnFilter } from '@/components/admin/TableColumnFilter';
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from '@/components/admin/AdminMobileFAB';

const KIOSK_STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "REVOKED", label: "Revoked" },
];

interface KioskDevice {
  id: string;
  name: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  lastUsedAt: string | null;
}

export function KioskAdmin() {
  const [devices, setDevices] = useState<KioskDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupCode, setSetupCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search, filter, and pagination state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const filteredDevices = React.useMemo(() => {
    return devices.filter((d) => {
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!d.name.toLowerCase().includes(q)) return false;
      }
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      return true;
    });
  }, [devices, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDevices.length / limit));
  const currentPage = Math.min(page, totalPages);
  const paginatedDevices = React.useMemo(() => {
    const start = (currentPage - 1) * limit;
    return filteredDevices.slice(start, start + limit);
  }, [filteredDevices, currentPage, limit]);

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    deviceId?: string;
    deviceName?: string;
    isLoading?: boolean;
  }>({
    isOpen: false,
    title: '',
    message: '',
  });

  const loadDevices = async () => {
    try {
      const data = await fetchApi<KioskDevice[]>('/api/admin/kiosk/devices');
      setDevices(data);
    } catch (err) {
      console.error(err);
      setError('Failed to load kiosk devices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fetchDevices = async () => {
      try {
        const data = await fetchApi<KioskDevice[]>('/api/admin/kiosk/devices');
        setDevices(data);
      } catch (err) {
        console.error(err);
        setError('Failed to load kiosk devices.');
      } finally {
        setLoading(false);
      }
    };
    void fetchDevices();
  }, []);

  const generateSetupCode = async () => {
    setGenerating(true);
    setSetupCode(null);
    setCopied(false);
    try {
      const data = await fetchApi<{ code: string }>('/api/admin/kiosk/setup-code', {
        method: 'POST',
      });
      setSetupCode(data.code);
    } catch (err) {
      console.error(err);
      setError('Failed to generate setup code.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = () => {
    if (setupCode) {
      navigator.clipboard.writeText(setupCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Close pairing code modal on Escape key press
  useEffect(() => {
    if (!setupCode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSetupCode(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setupCode]);

  const revokeDevice = (id: string, name: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Revoke Kiosk Device Access',
      message: `Are you sure you want to revoke access for "${name}"? This device will be immediately disconnected and will no longer be able to submit check-ins until re-enrolled.`,
      deviceId: id,
      deviceName: name,
    });
  };

  const handleConfirmRevoke = async () => {
    if (!confirmDialog.deviceId) return;
    try {
      setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
      await fetchApi(`/api/admin/kiosk/devices/${confirmDialog.deviceId}`, {
        method: 'DELETE',
      });
      await loadDevices();
      setConfirmDialog({ isOpen: false, title: '', message: '' });
    } catch (err) {
      console.error(err);
      setError('Failed to revoke device.');
      setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const mobileActions: MobileFabAction[] = [
    {
      id: "generate-code",
      label: "Generate Setup Code",
      icon: KeyRound,
      variant: "primary",
      onClick: generateSetupCode,
    },
    {
      id: "refresh-kiosk",
      label: "Refresh Devices",
      icon: RefreshCw,
      variant: "secondary",
      onClick: loadDevices,
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "status",
      title: "Status",
      value: statusFilter,
      activeLabel: KIOSK_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label,
      options: KIOSK_STATUS_OPTIONS,
      onChange: (val) => {
        setStatusFilter(val);
        setPage(1);
      },
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Devices"
        title="Kiosk Management"
      >
        <button
          onClick={generateSetupCode}
          disabled={generating}
          className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <KeyRound className="w-4 h-4 stroke-[1.8]" />
          {generating ? 'Generating...' : 'Generate Setup Code'}
        </button>
      </AdminPageHeader>

      {error && (
        <div className="bg-rose-50 text-rose-700 border border-rose-200 p-4 rounded-xl flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 flex-shrink-0 text-rose-600" />
          <p className="text-xs sm:text-sm font-medium">{error}</p>
        </div>
      )}

      {/* Enrolled Devices Section */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <div>
            <span className="text-xs font-medium text-slate-500">Connected Hardware</span>
            <h2 className="text-base font-semibold text-slate-900 mt-0.5">Enrolled Devices</h2>
          </div>
          {!loading && devices.length > 0 && (
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
              {devices.length} {devices.length === 1 ? 'device' : 'devices'}
            </span>
          )}
        </div>

        {loading ? (
          <div className="bg-white rounded-xl p-12 text-center text-sm font-medium text-slate-400 border border-slate-200/80 shadow-2xs">
            Loading devices...
          </div>
        ) : devices.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center flex flex-col items-center border border-slate-200/80 shadow-2xs">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
              <MonitorSmartphone className="w-6 h-6 stroke-[1.8]" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 mb-1">No devices enrolled</h3>
            <p className="text-xs text-slate-500">Generate a setup code above to connect your first tablet.</p>
          </div>
        ) : (
          <>
            {/* Search and Filters Toolbar */}
            <div className="space-y-2 mb-4">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none stroke-[1.8]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search devices by name..."
                    className="w-full pl-10 pr-9 py-2 rounded-xl bg-white border border-slate-200/80 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors font-medium"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setPage(1);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="text-xs font-semibold text-slate-500 hidden sm:block">
                  {filteredDevices.length} {filteredDevices.length === 1 ? "device" : "devices"}
                </div>
              </div>

              {/* Active Filter Chips & Reset */}
              {(searchQuery || statusFilter !== "ALL") && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="text-slate-400 font-medium">Active filters:</span>
                  {searchQuery && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                      Search: &ldquo;{searchQuery}&rdquo;
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setPage(1);
                        }}
                        className="hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {statusFilter !== "ALL" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                      Status: {KIOSK_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("ALL");
                          setPage(1);
                        }}
                        className="hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setStatusFilter("ALL");
                      setPage(1);
                    }}
                    className="text-blue-600 font-semibold hover:underline ml-auto cursor-pointer"
                  >
                    Reset all filters
                  </button>
                </div>
              )}
            </div>

            {/* Filtered Empty State */}
            {filteredDevices.length === 0 && (
              <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 shadow-2xs">
                <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                  <MonitorSmartphone className="h-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">No matching devices</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  No devices matched your search or status filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("ALL");
                    setPage(1);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            )}

            {/* DESKTOP TABLE VIEW */}
            {paginatedDevices.length > 0 && (
              <div className="hidden md:block bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-medium text-slate-500">
                        <th className="py-2 px-3.5">Device Name</th>
                        <th className="py-2 px-3.5">
                          <TableColumnFilter
                            title="Status"
                            value={statusFilter}
                            onChange={(val) => {
                              setStatusFilter(val);
                              setPage(1);
                            }}
                            options={KIOSK_STATUS_OPTIONS}
                          />
                        </th>
                        <th className="py-2 px-3.5">Last Active</th>
                        <th className="py-2 px-3.5">Enrolled At</th>
                        <th className="py-2 px-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedDevices.map((device) => (
                        <tr key={device.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3.5 font-medium text-slate-900 text-[12px]">
                            {device.name}
                          </td>
                          <td className="py-2.5 px-3.5">
                            {device.status === 'ACTIVE' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                Revoked
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap text-[11px]">
                            {device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString() : 'Never'}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap text-[11px]">
                            {new Date(device.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            {device.status === 'ACTIVE' && (
                              <button
                                onClick={() => revokeDevice(device.id, device.name)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 stroke-[1.8]" />
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* MOBILE CARDS VIEW */}
            {paginatedDevices.length > 0 && (
              <div className="md:hidden space-y-3">
                {paginatedDevices.map((device) => (
                  <div
                    key={device.id}
                    className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-2xs space-y-3"
                  >
                    {/* Header: Device Name & Status */}
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                          <MonitorSmartphone className="w-4 h-4 stroke-[1.8]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-slate-900 text-xs sm:text-[13px] block truncate" title={device.name}>
                            {device.name}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono block">
                            ID: {device.id.slice(0, 8)}...
                          </span>
                        </div>
                      </div>
                      {device.status === 'ACTIVE' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 shrink-0">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80 shrink-0">
                          Revoked
                        </span>
                      )}
                    </div>

                    {/* Metadata Box */}
                    <div className="bg-slate-50 border border-slate-200/60 rounded-lg p-2.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-slate-500">
                        <span>Last Active:</span>
                        <strong className="text-slate-800 font-medium">
                          {device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString() : 'Never'}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-slate-500">
                        <span>Enrolled Date:</span>
                        <strong className="text-slate-800 font-medium">
                          {new Date(device.createdAt).toLocaleDateString()}
                        </strong>
                      </div>
                    </div>

                    {/* Actions Footer */}
                    {device.status === 'ACTIVE' && (
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          onClick={() => revokeDevice(device.id, device.name)}
                          className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 stroke-[1.8]" />
                          Revoke Device Access
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Footer */}
            {filteredDevices.length > 0 && (
              <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4 mt-4">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="text-xs text-slate-500">
                    Showing <span className="font-semibold text-slate-900">{(currentPage - 1) * limit + 1}</span> to{" "}
                    <span className="font-semibold text-slate-900">
                      {Math.min(currentPage * limit, filteredDevices.length)}
                    </span>{" "}
                    of <span className="font-semibold text-slate-900">{filteredDevices.length}</span> devices
                  </div>

                  <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
                    <span className="text-xs text-slate-500 whitespace-nowrap">Rows per page:</span>
                    <Select
                      value={limit}
                      onValueChange={(val) => {
                        setLimit(Number(val));
                        setPage(1);
                      }}
                      dropdownPosition="top"
                      containerClassName="w-20"
                      className="py-1 px-2.5 text-xs font-semibold bg-slate-50 rounded-lg border border-slate-200 text-slate-700"
                      menuClassName="w-24 min-w-[90px]"
                      options={[
                        { value: 10, label: "10" },
                        { value: 20, label: "20" },
                        { value: 50, label: "50" },
                      ]}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4 stroke-[1.8]" />
                  </button>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p)}
                      className={`min-w-7 h-7 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        p === currentPage
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {p}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4 stroke-[1.8]" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Centered Confirm Modal */}
      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText="Revoke Access"
        variant="danger"
        isLoading={confirmDialog.isLoading}
        onConfirm={handleConfirmRevoke}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Centered Single-Use Pairing Code Modal */}
      {setupCode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-code-modal-title"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSetupCode(null);
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200">
            {/* Header (Clean typography, no icon box) */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <span className="text-[11px] font-medium text-slate-500 block">Kiosk Enrollment</span>
                <h3 id="setup-code-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                  Single-Use Pairing Code
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSetupCode(null)}
                aria-label="Close dialog"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 text-center space-y-4">
              <div className="flex items-center justify-center gap-3 my-2">
                <div className="text-4xl sm:text-5xl font-mono tracking-[0.25em] text-slate-900 font-bold select-all">
                  {setupCode}
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors text-slate-700 shrink-0 cursor-pointer"
                  title="Copy Code"
                  aria-label="Copy Pairing Code"
                >
                  {copied ? (
                    <Check className="w-5 h-5 text-emerald-600 stroke-[2]" />
                  ) : (
                    <Copy className="w-5 h-5 stroke-[1.8]" />
                  )}
                </button>
              </div>

              {copied && (
                <p className="text-xs text-emerald-600 font-medium">Copied code to clipboard!</p>
              )}

              <p className="text-slate-500 text-xs leading-relaxed max-w-sm mx-auto bg-slate-50 border border-slate-200/60 p-3 rounded-lg">
                Open <strong className="text-slate-900 font-semibold">/checkin/setup</strong> on the tablet and enter this code to connect it.
              </p>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
              <Button
                type="button"
                variant="primary"
                onClick={() => setSetupCode(null)}
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB
        actions={mobileActions}
        filters={mobileFilters}
        onResetAllFilters={() => {
          setStatusFilter("ALL");
          setPage(1);
        }}
      />
    </div>
  );
}

