"use client";

import * as React from "react";
import { fetchApi } from "../../../../lib/api-client";
import { Button } from "../../../../components/ui/Button";
import { Input } from "../../../../components/ui/Input";
import { Select } from "../../../../components/ui/Select";
import { Alert } from "../../../../components/ui/Alert";
import { ConfirmModal } from "../../../../components/ui/ConfirmModal";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import { Plus, ChevronDown, ChevronRight, Edit2, Trash2, Search, X, RefreshCw, Eye, EyeOff } from "lucide-react";

type Category = { id: string; name: string; isActive: boolean; orderIndex: number; };
type Service = { id: string; categoryId: string; name: string; description?: string | null; price: string; priceType: "FIXED" | "STARTING_AT" | "VARIES"; durationMinutes: number; isActive: boolean; orderIndex: number; variantName?: string };

export default function AdminServicesPage() {
  const [categories, setCategories] = React.useState<Category[]>([]);
  const [services, setServices] = React.useState<Service[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [message, setMessage] = React.useState<{ type: "success" | "error", text: string } | null>(null);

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
    onConfirm: () => { },
  });

  const [expandedCats, setExpandedCats] = React.useState<Record<string, boolean>>({});
  const [searchTerm, setSearchTerm] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  // Form states
  const [newCategoryName, setNewCategoryName] = React.useState("");
  const [isAddingCategory, setIsAddingCategory] = React.useState(false);

  const [addingServiceToCatId, setAddingServiceToCatId] = React.useState<string | null>(null);
  const [newService, setNewService] = React.useState({ name: "", variantName: "", description: "", price: "", priceType: "FIXED", durationMinutes: "30" });

  const [editingCategoryId, setEditingCategoryId] = React.useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = React.useState("");

  const [editingServiceId, setEditingServiceId] = React.useState<string | null>(null);
  const [editServiceState, setEditServiceState] = React.useState({ name: "", variantName: "", description: "", price: "", priceType: "FIXED", durationMinutes: "30" });

  const fetchData = React.useCallback(async () => {
    try {
      const [cats, svcs] = await Promise.all([
        fetchApi("/api/admin/service-categories"),
        fetchApi("/api/admin/services")
      ]);
      setCategories(cats as Category[]);
      setServices(svcs as Service[]);
    } catch (err: unknown) {
      setMessage({ type: "error", text: (err as Error).message });
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  // Handle Escape key to close any active modal panel
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isAddingCategory) setIsAddingCategory(false);
        if (editingCategoryId) setEditingCategoryId(null);
        if (addingServiceToCatId) setAddingServiceToCatId(null);
        if (editingServiceId) setEditingServiceId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAddingCategory, editingCategoryId, addingServiceToCatId, editingServiceId]);

  const filteredServices = React.useMemo(() => {
    return services.filter((svc) => {
      if (statusFilter === "ACTIVE" && !svc.isActive) return false;
      if (statusFilter === "INACTIVE" && svc.isActive) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const cat = categories.find((c) => c.id === svc.categoryId);
        const matchName = svc.name.toLowerCase().includes(q);
        const matchVariant = svc.variantName?.toLowerCase().includes(q);
        const matchDesc = svc.description?.toLowerCase().includes(q);
        const matchCat = cat?.name.toLowerCase().includes(q);
        if (!matchName && !matchVariant && !matchDesc && !matchCat) return false;
      }

      return true;
    });
  }, [services, statusFilter, searchTerm, categories]);

  const displayedCategories = React.useMemo(() => {
    if (!searchTerm.trim() && statusFilter === "ALL") {
      return categories;
    }
    const q = searchTerm.trim().toLowerCase();
    return categories.filter((cat) => {
      const hasMatchingServices = filteredServices.some((s) => s.categoryId === cat.id);
      const catMatchesSearch = q ? cat.name.toLowerCase().includes(q) : false;
      return hasMatchingServices || catMatchesSearch;
    });
  }, [categories, filteredServices, searchTerm, statusFilter]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fetchApi("/api/admin/service-categories", {
        method: "POST",
        body: JSON.stringify({ name: newCategoryName, isActive: true, orderIndex: categories.length }),
      });
      setNewCategoryName("");
      setIsAddingCategory(false);
      setMessage({ type: "success", text: "Category added successfully" });

      fetchData();
    } catch (err: unknown) {
      setMessage({ type: "error", text: (err as Error).message });
    }
  };

  const handleToggleCategory = (cat: Category) => {
    if (cat.isActive) {
      setConfirmDialog({
        isOpen: true,
        title: "Deactivate Category",
        message: `Are you sure you want to deactivate "${cat.name}"? All services in this category will be immediately hidden from customer booking.`,
        variant: "danger",
        confirmText: "Deactivate",
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          try {
            await fetchApi(`/api/admin/service-categories/${cat.id}`, {
              method: "PATCH",
              body: JSON.stringify({ isActive: false }),
            });
            fetchData();
          } catch (err: unknown) {
            setMessage({ type: "error", text: (err as Error).message });
          }
        },
      });
      return;
    }

    (async () => {
      try {
        await fetchApi(`/api/admin/service-categories/${cat.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: true }),
        });
        fetchData();
      } catch (err: unknown) {
        setMessage({ type: "error", text: (err as Error).message });
      }
    })();
  };

  const handleAddService = async (e: React.FormEvent, categoryId: string) => {
    e.preventDefault();
    try {
      await fetchApi("/api/admin/services", {
        method: "POST",
        body: JSON.stringify({
          categoryId,
          name: newService.name,
          variantName: newService.variantName || undefined,
          description: newService.description.trim() || undefined,
          price: parseFloat(newService.price) || 0,
          priceType: newService.priceType,
          durationMinutes: parseInt(newService.durationMinutes, 10) || 0,
          isActive: true,
          orderIndex: services.filter(s => s.categoryId === categoryId).length,
        }),
      });
      setAddingServiceToCatId(null);
      setNewService({ name: "", variantName: "", description: "", price: "", priceType: "FIXED", durationMinutes: "30" });
      setMessage({ type: "success", text: "Service added successfully" });

      fetchData();
    } catch (err: unknown) {
      setMessage({ type: "error", text: (err as Error).message });
    }
  };

  const handleToggleService = (svc: Service) => {
    if (svc.isActive) {
      setConfirmDialog({
        isOpen: true,
        title: "Hide Service",
        message: `Are you sure you want to hide "${svc.name}"? Customers will no longer be able to view or book this service online.`,
        variant: "danger",
        confirmText: "Hide Service",
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          try {
            await fetchApi(`/api/admin/services/${svc.id}`, {
              method: "PATCH",
              body: JSON.stringify({ isActive: false }),
            });
            fetchData();
          } catch (err: unknown) {
            setMessage({ type: "error", text: (err as Error).message });
          }
        },
      });
      return;
    }

    (async () => {
      try {
        await fetchApi(`/api/admin/services/${svc.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: true }),
        });
        fetchData();
      } catch (err: unknown) {
        setMessage({ type: "error", text: (err as Error).message });
      }
    })();
  };

  const handleUpdateCategory = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    try {
      await fetchApi(`/api/admin/service-categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editCategoryName }),
      });
      setEditingCategoryId(null);
      setMessage({ type: "success", text: "Category updated successfully" });
      fetchData();
    } catch (err: unknown) {
      setMessage({ type: "error", text: (err as Error).message });
    }
  };

  const handleDeleteCategory = (id: string, name?: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Category",
      message: `Are you sure you want to delete "${name || "this category"}"? All services within this category will also be permanently deleted.`,
      variant: "danger",
      confirmText: "Delete Category",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/service-categories/${id}`, { method: "DELETE" });
          setMessage({ type: "success", text: "Category deleted successfully" });
          fetchData();
        } catch (err: unknown) {
          setMessage({ type: "error", text: (err as Error).message });
        }
      },
    });
  };

  const handleUpdateService = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    try {
      await fetchApi(`/api/admin/services/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editServiceState.name,
          variantName: editServiceState.variantName || undefined,
          description: editServiceState.description.trim() || undefined,
          price: parseFloat(editServiceState.price) || 0,
          priceType: editServiceState.priceType,
          durationMinutes: parseInt(editServiceState.durationMinutes, 10) || 0,
        }),
      });
      setEditingServiceId(null);
      setMessage({ type: "success", text: "Service updated successfully" });
      fetchData();
    } catch (err: unknown) {
      setMessage({ type: "error", text: (err as Error).message });
    }
  };

  const handleDeleteService = (id: string, name?: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Service",
      message: `Are you sure you want to delete "${name || "this service"}"? This action cannot be undone.`,
      variant: "danger",
      confirmText: "Delete Service",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await fetchApi(`/api/admin/services/${id}`, { method: "DELETE" });
          setMessage({ type: "success", text: "Service deleted successfully" });
          fetchData();
        } catch (err: unknown) {
          setMessage({ type: "error", text: (err as Error).message });
        }
      },
    });
  };

  if (isLoading) return <div className="p-8">Loading services...</div>;

  const mobileActions: MobileFabAction[] = [
    {
      id: "add-category",
      label: "Add Category",
      icon: Plus,
      variant: "primary",
      onClick: () => setIsAddingCategory(true),
    },
    {
      id: "refresh-services",
      label: "Refresh Services",
      icon: RefreshCw,
      variant: "secondary",
      onClick: fetchData,
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "status",
      title: "Status",
      value: statusFilter,
      activeLabel:
        statusFilter === "ACTIVE"
          ? "Active"
          : statusFilter === "INACTIVE"
            ? "Inactive"
            : undefined,
      options: [
        { value: "ALL", label: "All Status" },
        { value: "ACTIVE", label: "Active" },
        { value: "INACTIVE", label: "Inactive" },
      ],
      onChange: (val) => setStatusFilter(val as "ALL" | "ACTIVE" | "INACTIVE"),
    },
  ];

  const formatPrice = (price: string, priceType: string) => {
    if (priceType === 'VARIES') return 'Varies';
    if (priceType === 'STARTING_AT') return `$${price}+`;
    return `$${price}`;
  };

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Catalog"
        title="Services Menu"
      >
        <button
          onClick={() => {
            setNewCategoryName("");
            setIsAddingCategory(true);
          }}
          className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Category
        </button>
      </AdminPageHeader>

      {message && <Alert type={message.type} message={message.text} />}

      {/* Search and Status Filter Toolbar */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none stroke-[1.8]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search services by name, variant, or category..."
              className="w-full pl-10 pr-10 py-2 text-xs sm:text-sm bg-white rounded-xl border border-slate-200/80 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-slate-900 placeholder:text-slate-400 font-medium transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status filter pills & count (Desktop) */}
          <div className="hidden md:flex flex-wrap items-center gap-1.5 sm:gap-2">
            {(["ALL", "ACTIVE", "INACTIVE"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${statusFilter === st
                    ? "bg-blue-600 text-white"
                    : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
                  }`}
              >
                {st === "ALL" ? "All Status" : st === "ACTIVE" ? "Active" : "Inactive"}
              </button>
            ))}

            <span className="text-xs font-semibold text-slate-500 pl-1 hidden sm:inline">
              {filteredServices.length} {filteredServices.length === 1 ? "service" : "services"}
            </span>
          </div>
        </div>

        {/* Active Filter Chips & Reset */}
        {(searchTerm || statusFilter !== "ALL") && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-400 font-medium">Active filters:</span>
            {searchTerm && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80">
                Search: &ldquo;{searchTerm}&rdquo;
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {statusFilter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80">
                Status: {statusFilter === "ACTIVE" ? "Active" : "Inactive"}
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchTerm("");
                setStatusFilter("ALL");
              }}
              className="text-blue-600 font-semibold hover:underline ml-auto cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3.5">
        {displayedCategories.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-slate-200/80 text-slate-400 text-sm font-semibold">
            No services found {searchTerm ? `matching "${searchTerm}"` : "for the selected filter"}.
          </div>
        ) : (
          displayedCategories.map(cat => {
            const isFiltering = Boolean(searchTerm.trim() || statusFilter !== "ALL");
            const isExpanded = isFiltering ? true : (expandedCats[cat.id] ?? false);
            const catServices = filteredServices.filter(s => s.categoryId === cat.id);

            return (
              <div
                key={cat.id}
                className={`bg-white rounded-xl border border-slate-200/80 transition-all overflow-hidden ${
                  isExpanded ? 'p-3.5 sm:p-5' : 'px-3.5 py-3 sm:px-5 sm:py-3.5'
                }`}
              >
                {/* Category Header */}
                <div className={`flex items-center justify-between gap-2 ${isExpanded ? 'pb-3 border-b border-slate-100 mb-3' : ''}`}>
                  <button
                    type="button"
                    onClick={() => setExpandedCats(prev => ({ ...prev, [cat.id]: !isExpanded }))}
                    className="flex items-center gap-2 sm:gap-2.5 hover:text-blue-600 transition-colors text-left min-w-0 flex-1 group cursor-pointer"
                  >
                    <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <h3 className={`text-sm sm:text-base font-bold font-sans truncate ${!cat.isActive ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                        {cat.name}
                      </h3>
                      <span className="text-[10px] sm:text-2xs font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0">
                        {catServices.length}
                      </span>
                      {!cat.isActive && (
                        <span className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200/80 px-1.5 py-0.5 rounded-full font-semibold shrink-0">
                          Inactive
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Category Actions */}
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setNewService({ name: "", variantName: "", description: "", price: "", priceType: "FIXED", durationMinutes: "30" });
                        setAddingServiceToCatId(cat.id);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
                      title="Add service to this category"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Add Service</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditCategoryName(cat.name);
                        setEditingCategoryId(cat.id);
                      }}
                      className="p-1 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer inline-flex items-center gap-1"
                      title="Rename category"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat)}
                      className="p-1 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer inline-flex items-center gap-1"
                      title={cat.isActive ? 'Deactivate category' : 'Activate category'}
                    >
                      {cat.isActive ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 sm:hidden text-slate-500" />
                          <span className="hidden sm:inline">Deactivate</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 sm:hidden text-blue-600" />
                          <span className="hidden sm:inline">Activate</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat.id, cat.name)}
                      className="p-1 sm:p-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200/80 transition-colors cursor-pointer"
                      title="Delete category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Category Body / Accordion Content */}
                {isExpanded && (
                  <div>
                    {catServices.length === 0 ? (
                      <div className="py-6 text-center text-slate-400 text-xs sm:text-sm font-semibold">
                        No services in this category yet. Click &quot;Add Service&quot; above to create one.
                      </div>
                    ) : (
                      (() => {
                        // Group services by name
                        const groupedServices: Record<string, Service[]> = {};
                        catServices.forEach(s => {
                          if (!groupedServices[s.name]) groupedServices[s.name] = [];
                          groupedServices[s.name].push(s);
                        });

                        return (
                          <div className="border border-slate-200/80 rounded-xl bg-slate-50/40 divide-y divide-slate-100 overflow-hidden">
                            {Object.entries(groupedServices).map(([groupName, groupSvcs]) => (
                              <div key={groupName} className="divide-y divide-slate-100">
                                {(groupSvcs.length > 1 || groupSvcs[0].variantName) && (
                                  <div className="bg-slate-100/70 px-3 py-1 sm:px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                                    <span>{groupName}</span>
                                    <span className="text-2xs font-medium text-slate-400 lowercase">{groupSvcs.length} variants</span>
                                  </div>
                                )}
                                {groupSvcs.map(svc => (
                                  <div
                                    key={svc.id}
                                    className="px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-2.5 hover:bg-white transition-colors"
                                  >
                                    {/* Left: Service info */}
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                        <h4 className={`text-xs sm:text-sm font-bold truncate ${!svc.isActive ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                                          {(groupSvcs.length > 1 || svc.variantName) ? (svc.variantName || 'Standard') : svc.name}
                                        </h4>
                                        {!svc.isActive && (
                                          <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-rose-50 text-rose-600 border border-rose-200/60 shrink-0">
                                            Hidden
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium mt-0.5 min-w-0">
                                        <span className="font-bold text-blue-600 shrink-0 text-xs sm:text-sm">
                                          {formatPrice(svc.price, svc.priceType)}
                                        </span>
                                        {Boolean(svc.durationMinutes && Number(svc.durationMinutes) > 0) && (
                                          <>
                                            <span className="text-slate-300 shrink-0">&bull;</span>
                                            <span className="shrink-0">{svc.durationMinutes} mins</span>
                                          </>
                                        )}
                                        {svc.description && (
                                          <>
                                            <span className="text-slate-300 shrink-0">&bull;</span>
                                            <span className="text-slate-400 truncate text-2xs sm:text-xs">
                                              {svc.description}
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {/* Right: Actions */}
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditServiceState({
                                            name: svc.name,
                                            variantName: svc.variantName || "",
                                            description: svc.description || "",
                                            price: String(svc.price),
                                            priceType: svc.priceType || "FIXED",
                                            durationMinutes: String(svc.durationMinutes || "30")
                                          });
                                          setEditingServiceId(svc.id);
                                        }}
                                        className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer inline-flex items-center gap-1"
                                        title="Edit service"
                                      >
                                        <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                                        <span className="hidden sm:inline">Edit</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleToggleService(svc)}
                                        className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                          svc.isActive
                                            ? "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200/80"
                                            : "text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200/80"
                                        }`}
                                        title={svc.isActive ? "Hide service from booking" : "Show service in booking"}
                                      >
                                        {svc.isActive ? (
                                          <>
                                            <Eye className="w-3.5 h-3.5 text-slate-400" />
                                            <span className="hidden sm:inline">Hide</span>
                                          </>
                                        ) : (
                                          <>
                                            <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                                            <span className="hidden sm:inline">Show</span>
                                          </>
                                        )}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleDeleteService(svc.id, svc.name)}
                                        className="p-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200/80 transition-colors cursor-pointer"
                                        title="Delete service"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 1. Add Category Modal (Centered Panel) */}
      {isAddingCategory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-category-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddingCategory(false);
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <span className="text-2xs font-medium text-slate-500 block">Catalog Management</span>
                <h3 id="add-category-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                  Add New Category
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingCategory(false)}
                aria-label="Close dialog"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleAddCategory} className="flex flex-col">
              <div className="p-5 space-y-4">
                <Input
                  label="Category Name"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Pedicures, Nail Art, Gel Enhancements..."
                  autoFocus
                />
              </div>
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                <Button type="button" variant="secondary" onClick={() => setIsAddingCategory(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary">
                  Save Category
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Rename Category Modal (Centered Panel) */}
      {editingCategoryId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-category-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingCategoryId(null);
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <span className="text-2xs font-medium text-slate-500 block">Category Settings</span>
                <h3 id="rename-category-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                  Rename Category
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCategoryId(null)}
                aria-label="Close dialog"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={(e) => handleUpdateCategory(e, editingCategoryId)} className="flex flex-col">
              <div className="p-5 space-y-4">
                <Input
                  label="Category Name"
                  required
                  value={editCategoryName}
                  onChange={(e) => setEditCategoryName(e.target.value)}
                  placeholder="e.g. Pedicures"
                  autoFocus
                />
              </div>
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                <Button type="button" variant="secondary" onClick={() => setEditingCategoryId(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary">
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Add Service Modal (Centered Panel) */}
      {addingServiceToCatId !== null && (() => {
        const targetCat = categories.find((c) => c.id === addingServiceToCatId);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-service-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAddingServiceToCatId(null);
            }}
          >
            <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[90vh] animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div className="min-w-0 pr-2">
                  <span className="text-2xs font-medium text-slate-500 block">
                    Category: {targetCat?.name || "Services"}
                  </span>
                  <h3 id="add-service-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    Add New Service
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingServiceToCatId(null)}
                  aria-label="Close dialog"
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Form */}
              <form onSubmit={(e) => handleAddService(e, addingServiceToCatId)} className="flex flex-col flex-1 overflow-y-auto">
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Service Name"
                      required
                      value={newService.name}
                      onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                      placeholder="e.g. Classic Manicure"
                      autoFocus
                    />
                    <Input
                      label="Variant (Optional)"
                      placeholder="e.g. Full Set, Refill..."
                      value={newService.variantName}
                      onChange={(e) => setNewService({ ...newService, variantName: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Select
                      label="Price Type"
                      value={newService.priceType}
                      onValueChange={(val) =>
                        setNewService({
                          ...newService,
                          priceType: val as "FIXED" | "STARTING_AT" | "VARIES",
                        })
                      }
                      options={[
                        { value: "FIXED", label: "Fixed" },
                        { value: "STARTING_AT", label: "Starts At (+)" },
                        { value: "VARIES", label: "Varies" },
                      ]}
                    />

                    <Input
                      label="Price ($)"
                      type="number"
                      step="0.01"
                      min="0"
                      required={newService.priceType !== "VARIES"}
                      disabled={newService.priceType === "VARIES"}
                      value={newService.price}
                      onChange={(e) => setNewService({ ...newService, price: e.target.value })}
                      placeholder="0.00"
                    />

                    <Input
                      label="Duration (Mins)"
                      type="number"
                      min="0"
                      required
                      value={newService.durationMinutes}
                      onChange={(e) => setNewService({ ...newService, durationMinutes: e.target.value })}
                      placeholder="30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Description (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="e.g. Includes classic manicure, hot towel, paraffin bath & high-gloss polish..."
                      value={newService.description}
                      onChange={(e) => setNewService({ ...newService, description: e.target.value })}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors resize-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                  <Button type="button" variant="secondary" onClick={() => setAddingServiceToCatId(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary">
                    Create Service
                  </Button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* 4. Edit Service Modal (Centered Panel) */}
      {editingServiceId !== null && (() => {
        const editingSvc = services.find((s) => s.id === editingServiceId);
        const targetCat = categories.find((c) => c.id === editingSvc?.categoryId);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-service-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setEditingServiceId(null);
            }}
          >
            <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[90vh] animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div className="min-w-0 pr-2">
                  <span className="text-2xs font-medium text-slate-500 block">
                    Category: {targetCat?.name || "Services"}
                  </span>
                  <h3 id="edit-service-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    Edit Service
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingServiceId(null)}
                  aria-label="Close dialog"
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Form */}
              <form onSubmit={(e) => handleUpdateService(e, editingServiceId)} className="flex flex-col flex-1 overflow-y-auto">
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Service Name"
                      required
                      value={editServiceState.name}
                      onChange={(e) => setEditServiceState({ ...editServiceState, name: e.target.value })}
                      placeholder="e.g. Classic Manicure"
                      autoFocus
                    />
                    <Input
                      label="Variant (Optional)"
                      placeholder="e.g. Full Set, Refill..."
                      value={editServiceState.variantName}
                      onChange={(e) => setEditServiceState({ ...editServiceState, variantName: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Select
                      label="Price Type"
                      value={editServiceState.priceType}
                      onValueChange={(val) =>
                        setEditServiceState({
                          ...editServiceState,
                          priceType: val as "FIXED" | "STARTING_AT" | "VARIES",
                        })
                      }
                      options={[
                        { value: "FIXED", label: "Fixed" },
                        { value: "STARTING_AT", label: "Starts At (+)" },
                        { value: "VARIES", label: "Varies" },
                      ]}
                    />

                    <Input
                      label="Price ($)"
                      type="number"
                      step="0.01"
                      min="0"
                      required={editServiceState.priceType !== "VARIES"}
                      disabled={editServiceState.priceType === "VARIES"}
                      value={editServiceState.price}
                      onChange={(e) => setEditServiceState({ ...editServiceState, price: e.target.value })}
                      placeholder="0.00"
                    />

                    <Input
                      label="Duration (Mins)"
                      type="number"
                      min="0"
                      required
                      value={editServiceState.durationMinutes}
                      onChange={(e) => setEditServiceState({ ...editServiceState, durationMinutes: e.target.value })}
                      placeholder="30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Description (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="e.g. Includes classic manicure, hot towel, paraffin bath & high-gloss polish..."
                      value={editServiceState.description}
                      onChange={(e) => setEditServiceState({ ...editServiceState, description: e.target.value })}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors resize-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                  <Button type="button" variant="secondary" onClick={() => setEditingServiceId(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary">
                    Save Changes
                  </Button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <ConfirmModal
    isOpen={confirmDialog.isOpen}
    title={confirmDialog.title}
    message={confirmDialog.message}
    variant={confirmDialog.variant}
    confirmText={confirmDialog.confirmText}
    onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
    onConfirm={confirmDialog.onConfirm}
  />

{/* Floating Action Button (FAB) Speed Dial for Mobile */ }
<AdminMobileFAB
  actions={mobileActions}
  filters={mobileFilters}
  onResetAllFilters={() => setStatusFilter("ALL")}
/>
    </div >
  );
}
