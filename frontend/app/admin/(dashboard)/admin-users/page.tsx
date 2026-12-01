"use client";

import * as React from "react";
import { fetchApi } from "../../../../lib/api-client";
import { Alert } from "../../../../components/ui/Alert";
import { ConfirmModal } from "../../../../components/ui/ConfirmModal";
import { Input } from "../../../../components/ui/Input";
import { Select } from "../../../../components/ui/Select";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { TableColumnFilter } from "../../../../components/admin/TableColumnFilter";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import { Plus, Shield, RefreshCw, X, UserPlus, Search, ChevronLeft, ChevronRight, Trash2, Lock, Eye } from "lucide-react";

export const PROTECTED_ROOT_EMAILS = [
  "admin@example.com",
  "owner@example.com",
];

export function isRootSuperAdmin(email?: string, isProtected?: boolean): boolean {
  if (isProtected) return true;
  if (!email) return false;
  return PROTECTED_ROOT_EMAILS.includes(email.toLowerCase().trim());
}

export function getRoleBadgeClass(role: string): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "bg-purple-50 text-purple-700 border border-purple-200";
    case "ADMIN":
      return "bg-blue-50 text-blue-700 border border-blue-200";
    case "MANAGER":
      return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    default:
      return "bg-slate-100 text-slate-700 border border-slate-200";
  }
}

interface AdminUser {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
  googleSubjectId: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  isProtected?: boolean;
}

const ADMIN_ROLE_OPTIONS = [
  { value: "ALL", label: "All Roles" },
  { value: "SUPER_ADMIN", label: "SUPER_ADMIN" },
  { value: "ADMIN", label: "ADMIN" },
  { value: "MANAGER", label: "MANAGER" },
];

const ADMIN_STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

export default function AdminUsersPage() {
  const [users, setUsers] = React.useState<AdminUser[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  // Search, filter, and pagination state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(10);
  
  // Create state
  const [showCreate, setShowCreate] = React.useState(false);
  const [newEmail, setNewEmail] = React.useState("");
  const [newRole, setNewRole] = React.useState("ADMIN");
  const [createLoading, setCreateLoading] = React.useState(false);
  const [createError, setCreateError] = React.useState("");

  // Role Modal state for selecting between SUPER_ADMIN, ADMIN, and MANAGER
  const [roleModal, setRoleModal] = React.useState<{
    isOpen: boolean;
    user: AdminUser | null;
    selectedRole: string;
  }>({
    isOpen: false,
    user: null,
    selectedRole: "MANAGER",
  });

  // Mobile detail modal state
  const [selectedUserDetail, setSelectedUserDetail] = React.useState<AdminUser | null>(null);

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = React.useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    variant?: "danger" | "primary";
    onConfirm: () => void | Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const filteredUsers = React.useMemo(() => {
    return users.filter((u) => {
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!u.email.toLowerCase().includes(q)) return false;
      }
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (statusFilter === "ACTIVE" && !u.isActive) return false;
      if (statusFilter === "INACTIVE" && u.isActive) return false;
      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / limit));
  const currentPage = Math.min(page, totalPages);
  const paginatedUsers = React.useMemo(() => {
    const start = (currentPage - 1) * limit;
    return filteredUsers.slice(start, start + limit);
  }, [filteredUsers, currentPage, limit]);

  const loadUsers = React.useCallback(async () => {
    try {
      setLoading(true);
      const [data, meRes] = await Promise.all([
        fetchApi<AdminUser[]>("/api/admin/admin-users"),
        fetchApi<{ user: { id: string; email: string; role: string } }>("/api/auth/me").catch(() => null),
      ]);
      setUsers(data);
      if (meRes?.user?.email) {
        setCurrentUserEmail(meRes.user.email.toLowerCase().trim());
      }
      setError("");
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to load admin users. Make sure you have SUPER_ADMIN privileges.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadUsers();
  }, [loadUsers]);

  // Close Create Modal on Escape key
  React.useEffect(() => {
    if (!showCreate) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !createLoading) {
        setShowCreate(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showCreate, createLoading]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateError("");
    try {
      await fetchApi("/api/admin/admin-users", {
        method: "POST",
        body: JSON.stringify({ email: newEmail.trim().toLowerCase(), role: newRole }),
      });
      setShowCreate(false);
      setNewEmail("");
      setNewRole("ADMIN");
      loadUsers();
    } catch (err: unknown) {
      setCreateError((err as Error).message || "Failed to create user");
    } finally {
      setCreateLoading(false);
    }
  };

  const handleToggleStatus = (id: string, currentStatus: boolean, email?: string, isProtected?: boolean) => {
    if (email && isRootSuperAdmin(email, isProtected)) {
      setError("Cannot deactivate protected root Super Admin accounts.");
      return;
    }
    if (email && email.toLowerCase().trim() === currentUserEmail && currentStatus) {
      setError("You cannot deactivate your own account.");
      return;
    }
    const action = currentStatus ? "Deactivate" : "Activate";
    setConfirmDialog({
      isOpen: true,
      title: `${action} Administrator`,
      message: currentStatus
        ? `Are you sure you want to deactivate ${email || "this administrator"}? They will lose access to the Admin Portal immediately.`
        : `Are you sure you want to activate ${email || "this administrator"}?`,
      variant: currentStatus ? "danger" : "primary",
      confirmText: action,
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/admin-users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ isActive: !currentStatus }),
          });
          loadUsers();
        } catch (err: unknown) {
          setError((err as Error).message || "Failed to update status");
        }
      },
    });
  };

  const handleOpenRoleModal = (user: AdminUser) => {
    if (isRootSuperAdmin(user.email, user.isProtected)) {
      setError("Cannot change the role of protected root Super Admin accounts.");
      return;
    }
    setRoleModal({
      isOpen: true,
      user,
      selectedRole: user.role === "SUPER_ADMIN" ? "ADMIN" : user.role === "ADMIN" ? "MANAGER" : "ADMIN",
    });
  };

  const handleConfirmRoleChange = () => {
    if (!roleModal.user) return;
    const targetUser = roleModal.user;
    const targetRole = roleModal.selectedRole;
    if (targetRole === targetUser.role) {
      setRoleModal((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Change Role to ${targetRole}`,
      message: `Are you sure you want to change the permissions for ${targetUser.email} to ${targetRole}?`,
      variant: targetRole === "SUPER_ADMIN" ? "primary" : "danger",
      confirmText: "Change Role",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/admin-users/${targetUser.id}`, {
            method: "PATCH",
            body: JSON.stringify({ role: targetRole }),
          });
          setRoleModal((prev) => ({ ...prev, isOpen: false, user: null }));
          loadUsers();
        } catch (err: unknown) {
          setError((err as Error).message || "Failed to update role");
        }
      },
    });
  };

  const handleRevokeSessions = (id: string, email?: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Revoke Active Sessions",
      message: `Are you sure you want to revoke all active sessions for ${email || "this administrator"}? They will be immediately logged out across all devices.`,
      variant: "danger",
      confirmText: "Revoke Sessions",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/admin-users/${id}/revoke-sessions`, {
            method: "POST",
          });
          loadUsers();
        } catch (err: unknown) {
          setError((err as Error).message || "Failed to revoke sessions");
        }
      },
    });
  };

  const handleDelete = (id: string, email: string, isProtected?: boolean, role?: string) => {
    if (isRootSuperAdmin(email, isProtected)) {
      setError("Cannot delete protected root Super Admin accounts.");
      return;
    }
    if (role === "SUPER_ADMIN") {
      setError("Super Admin accounts cannot be deleted directly. Demote to Admin or Manager role first.");
      return;
    }
    if (email.toLowerCase().trim() === currentUserEmail) {
      setError("You cannot delete your own account.");
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: "Delete Administrator Account",
      message: `Are you sure you want to permanently delete ${email}? This action is irreversible and all active sessions will be terminated immediately.`,
      variant: "danger",
      confirmText: "Delete Permanently",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/admin-users/${id}`, {
            method: "DELETE",
          });
          loadUsers();
        } catch (err: unknown) {
          setError((err as Error).message || "Failed to delete administrator");
        }
      },
    });
  };

  if (loading) return <div className="p-8 text-center text-sm font-semibold text-muted">Loading admin users...</div>;

  const mobileActions: MobileFabAction[] = [
    {
      id: "create-admin",
      label: "Add Admin",
      icon: Plus,
      variant: "primary",
      onClick: () => {
        setCreateError("");
        setShowCreate(true);
      },
    },
    {
      id: "refresh-users",
      label: "Refresh List",
      icon: RefreshCw,
      variant: "secondary",
      onClick: () => {
        loadUsers();
      },
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "role",
      title: "Role",
      value: roleFilter,
      activeLabel: ADMIN_ROLE_OPTIONS.find((o) => o.value === roleFilter)?.label,
      options: ADMIN_ROLE_OPTIONS,
      onChange: (val) => {
        setRoleFilter(val);
        setPage(1);
      },
    },
    {
      id: "status",
      title: "Status",
      value: statusFilter,
      activeLabel: ADMIN_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label,
      options: ADMIN_STATUS_OPTIONS,
      onChange: (val) => {
        setStatusFilter(val);
        setPage(1);
      },
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Access Control"
        title="Admin Users"
      >
        <button
          onClick={() => {
            setCreateError("");
            setShowCreate(true);
          }}
          className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2]" /> Add Admin
        </button>
      </AdminPageHeader>

      {error && <Alert type="error" message={error} />}

      {/* Create New Admin User Centered Modal */}
      {showCreate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-admin-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !createLoading) {
              setShowCreate(false);
            }
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-visible flex flex-col my-auto animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0 pr-2">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                  <UserPlus size={16} className="stroke-[1.8]" />
                </div>
                <div>
                  <span className="text-2xs font-medium text-slate-500 block">
                    Access Control
                  </span>
                  <h3 id="add-admin-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    Create New Admin User
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                disabled={createLoading}
                aria-label="Close dialog"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <X size={15} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreate} className="flex flex-col flex-1 overflow-visible">
              <div className="p-5 space-y-4 text-xs sm:text-sm flex-1 overflow-visible">
                {createError && <Alert type="error" message={createError} />}
                <Input
                  label="Email Address"
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="user@example.com"
                  autoFocus
                />
                <Select
                  label="Role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                >
                  <option value="MANAGER">MANAGER (Manager)</option>
                  <option value="ADMIN">ADMIN (Salon Owner)</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN (Full System Access)</option>
                </Select>
                <p className="text-2xs text-slate-500 leading-relaxed">
                  The new administrator can authenticate using Google SSO with this authorized email address.
                </p>
              </div>

              {/* Sticky Actions Footer */}
              <div className="p-4 bg-slate-50 rounded-b-2xl border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={createLoading}
                  onClick={() => setShowCreate(false)}
                  className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createLoading}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                >
                  {createLoading ? "Creating..." : "Create Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Role Modal */}
      {roleModal.isOpen && roleModal.user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center">
                  <Shield className="w-4 h-4 stroke-[1.8]" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-sm">Change Role</h3>
                  <p className="text-2xs text-slate-500">Update administrative privileges</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoleModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-2xs font-semibold text-slate-500 block mb-1">Administrator</label>
                <div className="text-xs font-semibold text-slate-900 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  {roleModal.user.email}
                </div>
              </div>
              <div>
                <label className="text-2xs font-semibold text-slate-500 block mb-1">Current Role</label>
                <div className="inline-flex">
                  <span className={`inline-flex rounded px-2 py-0.5 text-2xs font-semibold ${getRoleBadgeClass(roleModal.user.role)}`}>
                    {roleModal.user.role}
                  </span>
                </div>
              </div>
              <div>
                <label className="text-2xs font-semibold text-slate-500 block mb-1">Select New Role</label>
                <Select
                  value={roleModal.selectedRole}
                  onChange={(e) => setRoleModal((prev) => ({ ...prev, selectedRole: e.target.value }))}
                >
                  <option value="MANAGER">MANAGER (Manager)</option>
                  <option value="ADMIN">ADMIN (Salon Owner)</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN (Full System Access)</option>
                </Select>
                <p className="text-2xs text-slate-500 mt-2 leading-relaxed">
                  {roleModal.selectedRole === "SUPER_ADMIN" && "SUPER_ADMIN has full control over all system settings, monitoring, and admin users."}
                  {roleModal.selectedRole === "ADMIN" && "ADMIN can manage salon operations, business settings, and kiosks (no access to Monitoring or Admin Users)."}
                  {roleModal.selectedRole === "MANAGER" && "MANAGER can manage appointments, customers, services, events, and gallery (no access to Operations or Administration)."}
                </p>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRoleModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRoleChange}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Change Role
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && users.length === 0 && (
        <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 shadow-2xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
            <Shield className="h-6 w-6 stroke-[1.8]" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">No admin accounts found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Click &quot;Add Admin&quot; above to invite or create your first administrator.
          </p>
        </div>
      )}

      {/* Search and Filters Toolbar (Single row, no enclosing card) */}
      {!loading && users.length > 0 && (
        <div className="space-y-2">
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
                placeholder="Search admin by email..."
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
              {filteredUsers.length} {filteredUsers.length === 1 ? "account" : "accounts"}
            </div>
          </div>

          {/* Active Filter Chips & Reset */}
          {(searchQuery || roleFilter !== "ALL" || statusFilter !== "ALL") && (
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
              {roleFilter !== "ALL" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                  Role: {ADMIN_ROLE_OPTIONS.find((o) => o.value === roleFilter)?.label}
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilter("ALL");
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
                  Status: {ADMIN_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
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
                  setRoleFilter("ALL");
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
      )}

      {/* Filtered Empty State */}
      {!loading && users.length > 0 && filteredUsers.length === 0 && (
        <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 shadow-2xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
            <Shield className="h-6 w-6 stroke-[1.8]" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">No matching administrators</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            No accounts matched your search or filters. Try adjusting your search term.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setRoleFilter("ALL");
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
      {!loading && paginatedUsers.length > 0 && (
        <div className="hidden md:block bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-medium text-slate-500">
                  <th className="py-2 px-3.5 whitespace-nowrap">Email</th>
                  <th className="py-2 px-3.5 whitespace-nowrap">
                    <TableColumnFilter
                      title="Role"
                      value={roleFilter}
                      onChange={(val) => {
                        setRoleFilter(val);
                        setPage(1);
                      }}
                      options={ADMIN_ROLE_OPTIONS}
                    />
                  </th>
                  <th className="py-2 px-3.5 whitespace-nowrap">
                    <TableColumnFilter
                      title="Status"
                      value={statusFilter}
                      onChange={(val) => {
                        setStatusFilter(val);
                        setPage(1);
                      }}
                      options={ADMIN_STATUS_OPTIONS}
                    />
                  </th>
                  <th className="py-2 px-3.5 whitespace-nowrap">Google Linked</th>
                  <th className="py-2 px-3.5 whitespace-nowrap">Last Login</th>
                  <th className="py-2 px-3.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedUsers.map((user) => {
                  const isRoot = isRootSuperAdmin(user.email, user.isProtected);
                  const isSelf = user.email.toLowerCase().trim() === currentUserEmail;
                  const isSuper = user.role === "SUPER_ADMIN";

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3.5 font-medium text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-[12px]">{user.email}</span>
                          {isRoot && (
                            <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0">
                              <Lock className="w-2.5 h-2.5" /> Root Owner
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200 shrink-0">
                              (You)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-medium shrink-0 ${getRoleBadgeClass(user.role)}`}>
                          {user.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-medium shrink-0 border ${user.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                          {user.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap text-[11px]">
                        {user.googleSubjectId ? 'Yes' : 'No'}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap text-[11px]">
                        {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            onClick={() => handleOpenRoleModal(user)}
                            disabled={isRoot || isSelf}
                            className="inline-flex items-center gap-1 px-2 py-1 text-2xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                            title={
                              isRoot
                                ? "Protected Root Super Admin cannot be demoted"
                                : isSelf
                                ? "You cannot demote yourself"
                                : "Change Role"
                            }
                          >
                            <Shield className="w-3 h-3 stroke-[1.8]" />
                            Change Role
                          </button>
                          <button
                            onClick={() => handleToggleStatus(user.id, user.isActive, user.email, user.isProtected)}
                            disabled={isRoot || (isSelf && user.isActive)}
                            className={`inline-flex items-center px-2 py-1 text-2xs font-semibold rounded border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer ${
                              user.isActive
                                ? "text-rose-700 bg-white hover:bg-rose-50 border-rose-200"
                                : "text-emerald-700 bg-white hover:bg-emerald-50 border-emerald-200"
                            }`}
                            title={
                              isRoot
                                ? "Protected Root Super Admin cannot be deactivated"
                                : isSelf
                                ? "You cannot deactivate yourself"
                                : user.isActive ? "Deactivate" : "Activate"
                            }
                          >
                            {user.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            onClick={() => handleRevokeSessions(user.id, user.email)}
                            className="p-1 text-amber-700 hover:text-amber-800 hover:bg-amber-50 rounded border border-transparent hover:border-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            title="Revoke Sessions"
                          >
                            <RefreshCw className="w-3.5 h-3.5 stroke-[1.8]" />
                          </button>
                          <button
                            onClick={() => handleDelete(user.id, user.email, user.isProtected, user.role)}
                            disabled={isRoot || isSuper || isSelf}
                            className="p-1 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded border border-transparent hover:border-rose-200 disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                            title={
                              isRoot
                                ? "Protected Root Super Admin cannot be deleted"
                                : isSuper
                                ? "Super Admin accounts cannot be deleted directly. Demote to Admin role first."
                                : isSelf
                                ? "You cannot delete yourself"
                                : "Delete Administrator"
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5 stroke-[1.8]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MOBILE CARDS VIEW */}
      {!loading && paginatedUsers.length > 0 && (
        <div className="md:hidden space-y-2">
          {paginatedUsers.map((user) => {
            const isRoot = isRootSuperAdmin(user.email, user.isProtected);
            const isSelf = user.email.toLowerCase().trim() === currentUserEmail;

            return (
              <div
                key={user.id}
                className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors"
              >
                {/* Row 1: Email + Badges */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate" title={user.email}>
                      {user.email}
                    </span>
                    {isRoot && (
                      <span className="inline-flex items-center gap-0.5 bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0">
                        <Lock className="w-2.5 h-2.5" /> Root
                      </span>
                    )}
                    {isSelf && (
                      <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1 py-0.2 rounded border border-blue-200 shrink-0">
                        (You)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${getRoleBadgeClass(user.role)}`}>
                      {user.role}
                    </span>
                    <span className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold shrink-0 border ${
                      user.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80' : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}>
                      {user.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>

                {/* Row 2: Secondary info + Detail button */}
                <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                  <span className="text-[11px] text-slate-400 truncate">
                    {user.lastLoginAt ? `Login: ${new Date(user.lastLoginAt).toLocaleDateString()}` : "Never logged in"} • {user.googleSubjectId ? "Google Linked" : "Standard"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedUserDetail(user)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Detail</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mobile Admin User Detail Centered Modal */}
      {selectedUserDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-detail-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedUserDetail(null)}
        >
          <div
            className="bg-white rounded-2xl p-5 max-w-sm sm:max-w-md w-full shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 my-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                  {isRootSuperAdmin(selectedUserDetail.email, selectedUserDetail.isProtected) ? (
                    <Lock className="w-4 h-4 text-amber-600 stroke-[1.8]" />
                  ) : (
                    <Shield className="w-4 h-4 text-blue-600 stroke-[1.8]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 id="user-detail-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {selectedUserDetail.email}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    {isRootSuperAdmin(selectedUserDetail.email, selectedUserDetail.isProtected) && (
                      <span className="inline-flex items-center gap-0.5 bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded text-[10px] font-semibold">
                        Root Owner
                      </span>
                    )}
                    {selectedUserDetail.email.toLowerCase().trim() === currentUserEmail && (
                      <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1 py-0.2 rounded border border-blue-200">
                        (You)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body - Details List */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Role:</span>
                <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${getRoleBadgeClass(selectedUserDetail.role)}`}>
                  {selectedUserDetail.role}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Account Status:</span>
                <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                  selectedUserDetail.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80' : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}>
                  {selectedUserDetail.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Google Linked:</span>
                <span className="font-medium text-slate-800">
                  {selectedUserDetail.googleSubjectId ? "Connected" : "Not connected"}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Last Login:</span>
                <span className="font-medium text-slate-800">
                  {selectedUserDetail.lastLoginAt ? new Date(selectedUserDetail.lastLoginAt).toLocaleString() : "Never"}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Created At:</span>
                <span className="font-medium text-slate-800">
                  {selectedUserDetail.createdAt ? new Date(selectedUserDetail.createdAt).toLocaleDateString() : "—"}
                </span>
              </div>
            </div>

            {/* Modal Actions Footer */}
            {(() => {
              const user = selectedUserDetail;
              const isRoot = isRootSuperAdmin(user.email, user.isProtected);
              const isSelf = user.email.toLowerCase().trim() === currentUserEmail;
              const isSuper = user.role === "SUPER_ADMIN";

              return (
                <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserDetail(null);
                        handleOpenRoleModal(user);
                      }}
                      disabled={isRoot || isSelf}
                      className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5 text-slate-600 stroke-[1.8]" />
                      <span>Change Role</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserDetail(null);
                        handleToggleStatus(user.id, user.isActive, user.email, user.isProtected);
                      }}
                      disabled={isRoot || (isSelf && user.isActive)}
                      className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        user.isActive
                          ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200"
                          : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {user.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserDetail(null);
                        handleRevokeSessions(user.id, user.email);
                      }}
                      className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 stroke-[1.8]" />
                      <span>Revoke Sessions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserDetail(null);
                        handleDelete(user.id, user.email, user.isProtected, user.role);
                      }}
                      disabled={isRoot || isSuper || isSelf}
                      className="py-2 px-3 text-xs font-semibold rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 stroke-[1.8]" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Pagination Footer */}
      {!loading && filteredUsers.length > 0 && (
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-900">{(currentPage - 1) * limit + 1}</span> to{" "}
              <span className="font-semibold text-slate-900">
                {Math.min(currentPage * limit, filteredUsers.length)}
              </span>{" "}
              of <span className="font-semibold text-slate-900">{filteredUsers.length}</span> accounts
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

      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        variant={confirmDialog.variant}
        confirmText={confirmDialog.confirmText}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
      />

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB
        actions={mobileActions}
        filters={mobileFilters}
        onResetAllFilters={() => {
          setRoleFilter("ALL");
          setStatusFilter("ALL");
          setPage(1);
        }}
      />
    </div>
  );
}

