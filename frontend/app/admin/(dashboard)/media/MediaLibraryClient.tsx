"use client";
import React, { useState, useEffect, useRef } from "react";
import { fetchApi } from "../../../../lib/api-client";
import {
  Upload,
  Trash2,
  Edit2,
  Eye,
  EyeOff,
  Star,
  X,
  Check,
  MoreVertical,
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import Image from "next/image";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { Select } from "../../../../components/ui/Select";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
type MediaUsage = "HERO" | "GALLERY" | "ABOUT";
interface MediaAsset {
  id: string;
  filename: string;
  originalFilename: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  altText: string | null;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  usage: MediaUsage;
  createdAt: string;
  updatedAt: string;
}
type ModalType = "none" | "alert" | "confirm" | "prompt" | "upload_choice";
interface ModalState {
  type: ModalType;
  title: string;
  message: string;
  defaultValue?: string;
  onConfirm?: (value?: string) => void;
  onCancel?: () => void;
  confirmText?: string;
  cancelText?: string;
  file?: File;
  previewUrl?: string;
  imgWidth?: number;
  imgHeight?: number;
}
export default function MediaLibraryClient() {
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<
    "ALL" | "HERO" | "GALLERY" | "ABOUT" | "HIDDEN"
  >("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState<number>(12);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [modal, setModal] = useState<ModalState>({
    type: "none",
    title: "",
    message: "",
  });
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        !(e.target as Element).closest(".action-dropdown-container") &&
        !(e.target as Element).closest(".mobile-media-bottom-sheet")
      ) {
        setOpenDropdownId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener("click", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
  const closeModal = () => setModal({ type: "none", title: "", message: "" });
  const loadMedia = async () => {
    try {
      const data = await fetchApi<MediaAsset[]>("/api/admin/media");
      setMedia(data);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "Failed to load media");
      } else {
        setError("Failed to load media");
      }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMedia();
  }, []);
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.size > 10 * 1024 * 1024) {
      setModal({
        type: "alert",
        title: "File too large",
        message: "File is too large (max 10MB)",
        confirmText: "OK",
        onConfirm: closeModal,
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      setModal({
        type: "upload_choice",
        title: "Upload Image",
        message: "Where should this image be used?",
        file,
        previewUrl,
        imgWidth: img.width,
        imgHeight: img.height,
        onCancel: () => {
          if (fileInputRef.current) fileInputRef.current.value = "";
          URL.revokeObjectURL(previewUrl);
          closeModal();
        },
      });
    };
    img.src = previewUrl;
  };
  const processUpload = async (file: File, usage: MediaUsage) => {
    if (modal.previewUrl) URL.revokeObjectURL(modal.previewUrl);
    closeModal();
    const formData = new FormData();
    formData.append("file", file);
    formData.append("usage", usage);
    setUploading(true);
    try {
      const response = await fetch("/api/admin/media", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.message || "Upload failed");
      }
      await loadMedia();
    } catch (err: unknown) {
      setModal({
        type: "alert",
        title: "Upload Failed",
        message: err instanceof Error ? err.message : "Upload failed",
        confirmText: "OK",
        onConfirm: closeModal,
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };
  const handleDelete = (id: string) => {
    setModal({
      type: "confirm",
      title: "Delete Image",
      message: "Are you sure you want to delete this image?",
      confirmText: "Delete",
      cancelText: "Cancel",
      onConfirm: async () => {
        closeModal();
        try {
          await fetchApi(`/api/admin/media/${id}`, { method: "DELETE" });
          await loadMedia();
        } catch (err: unknown) {
          setModal({
            type: "alert",
            title: "Delete Failed",
            message: err instanceof Error ? err.message : "Failed to delete",
            confirmText: "OK",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };
  const handleSetHero = (id: string) => {
    setModal({
      type: "confirm",
      title: "Set Active Hero",
      message: "Set this image as the active Homepage Hero?",
      confirmText: "Set Hero",
      cancelText: "Cancel",
      onConfirm: async () => {
        closeModal();
        try {
          await fetchApi(`/api/admin/media/${id}/hero`, { method: "PATCH" });
          await loadMedia();
        } catch (err: unknown) {
          setModal({
            type: "alert",
            title: "Update Failed",
            message: err instanceof Error ? err.message : "Failed to set hero",
            confirmText: "OK",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };
  const handleSetAbout = (id: string) => {
    setModal({
      type: "confirm",
      title: "Set Active About Image",
      message: "Set this image as the active About page image?",
      confirmText: "Set About",
      cancelText: "Cancel",
      onConfirm: async () => {
        closeModal();
        try {
          await fetchApi(`/api/admin/media/${id}/about`, { method: "PATCH" });
          await loadMedia();
        } catch (err: unknown) {
          setModal({
            type: "alert",
            title: "Update Failed",
            message:
              err instanceof Error ? err.message : "Failed to set about image",
            confirmText: "OK",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };
  const toggleActive = async (asset: MediaAsset) => {
    try {
      await fetchApi(`/api/admin/media/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !asset.isActive }),
      });
      await loadMedia();
    } catch (err: unknown) {
      setModal({
        type: "alert",
        title: "Update Failed",
        message: err instanceof Error ? err.message : "Failed to update status",
        confirmText: "OK",
        onConfirm: closeModal,
      });
    }
  };
  const toggleFeatured = async (asset: MediaAsset) => {
    try {
      await fetchApi(`/api/admin/media/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isFeatured: !asset.isFeatured }),
      });
      await loadMedia();
    } catch (err: unknown) {
      setModal({
        type: "alert",
        title: "Update Failed",
        message:
          err instanceof Error
            ? err.message
            : "Failed to update featured status",
        confirmText: "OK",
        onConfirm: closeModal,
      });
    }
  };
  const updateAltText = (asset: MediaAsset) => {
    setModal({
      type: "prompt",
      title: "Update Alt Text",
      message: "Enter alt text for accessibility & SEO:",
      defaultValue: asset.altText || "",
      confirmText: "Save",
      cancelText: "Cancel",
      onConfirm: async (val?: string) => {
        closeModal();
        try {
          await fetchApi(`/api/admin/media/${asset.id}`, {
            method: "PATCH",
            body: JSON.stringify({ altText: val }),
          });
          await loadMedia();
        } catch (err: unknown) {
          setModal({
            type: "alert",
            title: "Update Failed",
            message:
              err instanceof Error ? err.message : "Failed to update alt text",
            confirmText: "OK",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };
  const filteredMedia = media.filter((m) => {
    const matchesFilter =
      filter === "ALL"
        ? true
        : filter === "HIDDEN"
        ? !m.isActive
        : m.usage === filter;

    if (!matchesFilter) return false;

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const matchName =
        m.originalFilename?.toLowerCase().includes(q) ||
        m.filename?.toLowerCase().includes(q);
      const matchAlt = m.altText?.toLowerCase().includes(q);
      if (!matchName && !matchAlt) return false;
    }

    return true;
  });

  const totalFiltered = filteredMedia.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFiltered);
  const paginatedMedia = filteredMedia.slice(startIndex, endIndex);
  const galleryCount = media.filter((m) => m.usage === "GALLERY").length;
  const isGalleryFull = galleryCount >= 200;
  const mobileActions: MobileFabAction[] = [
    {
      id: "upload-image",
      label: "Upload Image",
      icon: Upload,
      variant: "primary",
      onClick: handleUploadClick,
    },
    {
      id: "refresh-media",
      label: "Refresh Media",
      icon: RefreshCw,
      variant: "secondary",
      onClick: loadMedia,
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "usage",
      title: "Usage",
      value: filter,
      activeLabel:
        filter === "HERO"
          ? "Hero"
          : filter === "GALLERY"
          ? "Gallery"
          : filter === "ABOUT"
          ? "About"
          : filter === "HIDDEN"
          ? "Hidden"
          : undefined,
      options: [
        { value: "ALL", label: "All Media" },
        { value: "HERO", label: "Hero" },
        { value: "GALLERY", label: "Gallery" },
        { value: "ABOUT", label: "About" },
        { value: "HIDDEN", label: "Hidden" },
      ],
      onChange: (val) => {
        setFilter(val as MediaUsage | "ALL" | "HIDDEN");
        setCurrentPage(1);
      },
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Assets"
        title="Media Library"
      >
        <span
          className={`text-xs px-3 py-1.5 rounded-lg font-medium inline-block border ${
            isGalleryFull
              ? "bg-rose-50 text-rose-600 border-rose-200"
              : "bg-slate-100 text-slate-700 border-slate-200"
          }`}
        >
          Gallery: {galleryCount} / 200
        </span>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept="image/jpeg,image/png,image/webp"
        />
        <button
          onClick={handleUploadClick}
          disabled={uploading}
          className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <Upload size={14} className="stroke-[1.8]" />
          {uploading ? "Uploading..." : "Upload Image"}
        </button>
      </AdminPageHeader>

      {/* Search, Filter, and Rows Per Page Toolbar */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none stroke-[1.8]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by filename or alt text..."
              className="w-full pl-10 pr-10 py-2 text-xs sm:text-sm bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors font-medium"
            />
            {searchTerm && (
              <button
                onClick={() => {
                  setSearchTerm("");
                  setCurrentPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Chips & Rows per page (Desktop) */}
          <div className="hidden md:flex flex-wrap items-center gap-1.5 sm:gap-2">
            {(["ALL", "HERO", "GALLERY", "ABOUT", "HIDDEN"] as const).map((f) => (
              <button
                key={f}
                onClick={() => {
                  setFilter(f);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 text-xs rounded-lg transition-colors cursor-pointer shadow-2xs ${
                  filter === f
                    ? "bg-blue-600 text-white font-semibold"
                    : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900 font-medium"
                }`}
              >
                {f.charAt(0) + f.slice(1).toLowerCase()}
              </button>
            ))}
            <span className="text-xs font-semibold text-slate-500 pl-1 hidden sm:inline">
              {totalFiltered} {totalFiltered === 1 ? "asset" : "assets"}
            </span>
          </div>
        </div>

        {/* Active Filter Chips & Reset */}
        {(searchTerm || filter !== "ALL") && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-400 font-medium">Active filters:</span>
            {searchTerm && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Search: &ldquo;{searchTerm}&rdquo;
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setCurrentPage(1);
                  }}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {filter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Usage: {filter.charAt(0) + filter.slice(1).toLowerCase()}
                <button
                  type="button"
                  onClick={() => {
                    setFilter("ALL");
                    setCurrentPage(1);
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
                setSearchTerm("");
                setFilter("ALL");
                setCurrentPage(1);
              }}
              className="text-blue-600 font-semibold hover:underline ml-auto cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="text-center py-12 text-sm font-medium text-slate-400">Loading media...</div>
      ) : error ? (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm font-medium">{error}</div>
      ) : filteredMedia.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-slate-200/80 shadow-2xs text-slate-400 text-sm font-medium">
          No media found {searchTerm ? "matching your search" : "for this filter"}.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {paginatedMedia.map((asset) => (
            <div
              key={asset.id}
              className={`media-card bg-white rounded-xl p-3 border border-slate-200/80 shadow-2xs hover:shadow-md transition-shadow flex flex-col group relative ${
                openDropdownId === asset.id ? "z-20" : "z-0"
              }`}
            >
              <div className="relative aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden rounded-lg">
                <Image
                  src={`/media/${asset.filename}`}
                  alt={asset.altText || asset.originalFilename}
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className={`object-cover ${!asset.isActive ? "opacity-50 grayscale" : ""}`}
                />
                {!asset.isActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px]">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/85 backdrop-blur-md border border-white/15 text-slate-200 text-xs font-medium shadow-sm">
                      <EyeOff size={12} className="text-slate-400" />
                      Hidden
                    </span>
                  </div>
                )}

                {asset.usage === "HERO" && asset.isActive && (
                  <div className="absolute top-2.5 left-2.5 h-7 inline-flex items-center gap-1.5 px-2.5 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/15 text-white text-[11px] font-medium shadow-sm tracking-wide">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                    <span>Hero</span>
                  </div>
                )}

                {asset.usage === "GALLERY" &&
                  asset.isFeatured &&
                  asset.isActive && (
                    <div className="absolute top-2.5 left-2.5 h-7 inline-flex items-center gap-1.5 px-2.5 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/15 text-white text-[11px] font-medium shadow-sm tracking-wide">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span>Homepage</span>
                    </div>
                  )}

                {asset.usage === "GALLERY" &&
                  !asset.isFeatured &&
                  asset.isActive && (
                    <div className="absolute top-2.5 left-2.5 h-7 inline-flex items-center gap-1.5 px-2.5 rounded-full bg-slate-900/60 backdrop-blur-md border border-white/10 text-slate-300 text-[11px] font-medium shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                      <span>Gallery</span>
                    </div>
                  )}

                {asset.usage === "ABOUT" && asset.isActive && (
                  <div className="absolute top-2.5 left-2.5 h-7 inline-flex items-center gap-1.5 px-2.5 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/15 text-white text-[11px] font-medium shadow-sm tracking-wide">
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                    <span>About</span>
                  </div>
                )}
              </div>
              {/* Actions Dropdown Button */}
              <div className="absolute top-[22px] right-[22px] z-10 action-dropdown-container">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenDropdownId(
                      openDropdownId === asset.id ? null : asset.id,
                    );
                  }}
                  className={`w-7 h-7 rounded-full bg-slate-900/60 hover:bg-slate-900/85 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors shadow-xs cursor-pointer ${openDropdownId === asset.id ? "opacity-100" : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100"}`}
                  aria-label="More options"
                >
                  <MoreVertical size={13} />
                </button>
                {/* Actions Menu: Popover on Desktop Only */}
                {openDropdownId === asset.id && (
                  <div
                    role="menu"
                    aria-label="Image options"
                    className="hidden md:flex absolute z-50 top-full right-0 mt-1.5 w-48 bg-white rounded-xl shadow-lg border border-slate-200/90 p-1 flex-col animate-in fade-in zoom-in-95 duration-150"
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenDropdownId(null);
                        toggleActive(asset);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                    >
                      {asset.isActive ? (
                        <EyeOff size={14} className="text-slate-400 shrink-0 stroke-[1.8]" />
                      ) : (
                        <Eye size={14} className="text-slate-400 shrink-0 stroke-[1.8]" />
                      )}
                      <span>{asset.isActive ? "Hide Image" : "Show Image"}</span>
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenDropdownId(null);
                        updateAltText(asset);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                    >
                      <Edit2 size={14} className="text-slate-400 shrink-0 stroke-[1.8]" />
                      <span>Edit Alt Text</span>
                    </button>

                    {asset.usage === "HERO" && !asset.isActive && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenDropdownId(null);
                          handleSetHero(asset.id);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                      >
                        <Star size={14} className="text-amber-500 shrink-0 stroke-[1.8]" />
                        <span>Set as Active Hero</span>
                      </button>
                    )}

                    {asset.usage === "ABOUT" && !asset.isActive && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenDropdownId(null);
                          handleSetAbout(asset.id);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                      >
                        <Star size={14} className="text-purple-600 shrink-0 stroke-[1.8]" />
                        <span>Set as Active About</span>
                      </button>
                    )}

                    {asset.usage === "GALLERY" && asset.isActive && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenDropdownId(null);
                          toggleFeatured(asset);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                      >
                        <Star
                          size={14}
                          className={`shrink-0 stroke-[1.8] ${
                            asset.isFeatured ? "text-slate-400" : "text-amber-500"
                          }`}
                        />
                        <span>
                          {asset.isFeatured
                            ? "Remove from Homepage"
                            : "Feature on Homepage"}
                        </span>
                      </button>
                    )}

                    <div className="border-t border-slate-100 my-1"></div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenDropdownId(null);
                        handleDelete(asset.id);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs font-medium rounded-lg text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors border-0 cursor-pointer"
                    >
                      <Trash2 size={14} className="shrink-0 stroke-[1.8]" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="p-2.5 flex flex-col flex-1 gap-1.5">
                <div
                  className="text-xs font-semibold text-slate-900 truncate"
                  title={asset.originalFilename}
                >
                  {asset.originalFilename}
                </div>
                <div className="flex justify-between items-center text-2xs text-slate-500">
                  <span>{(asset.size / 1024 / 1024).toFixed(2)} MB</span>
                  <span>
                    {asset.width} × {asset.height}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* Pagination Footer */}
      {!loading && !error && filteredMedia.length > 0 && (
        <div className="bg-white rounded-xl px-5 py-3 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-900">{startIndex + 1}</span> to{" "}
              <span className="font-semibold text-slate-900">{endIndex}</span> of{" "}
              <span className="font-semibold text-slate-900">{totalFiltered}</span> assets
              {searchTerm && <span> (filtered)</span>}
            </div>

            <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
              <span className="text-xs text-slate-500 whitespace-nowrap">Items per page:</span>
              <Select
                value={pageSize}
                onValueChange={(val) => {
                  setPageSize(Number(val));
                  setCurrentPage(1);
                }}
                dropdownPosition="top"
                containerClassName="w-20"
                className="py-1 px-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                menuClassName="w-24 min-w-[90px]"
                options={[
                  { value: 12, label: "12" },
                  { value: 24, label: "24" },
                  { value: 48, label: "48" },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Previous page"
            >
              <ChevronLeft className="w-4 h-4 stroke-[1.8]" />
            </button>
            <span className="text-xs font-semibold text-slate-700 px-2">
              Page {safePage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Next page"
            >
              <ChevronRight className="w-4 h-4 stroke-[1.8]" />
            </button>
          </div>
        </div>
      )}
      {/* Modal */}
      {modal.type !== "none" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center shrink-0">
              <h3 className="font-semibold text-base text-slate-900">
                {modal.title}
              </h3>
              <button
                onClick={modal.onCancel || closeModal}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              <p className="text-slate-500 text-xs sm:text-sm mb-4 leading-relaxed">{modal.message}</p>
              {modal.type === "upload_choice" && (
                <div className="space-y-4 mb-4">
                  {modal.previewUrl && (
                    <div className="relative aspect-video bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                      <Image src={modal.previewUrl} alt="Preview" fill unoptimized className="object-contain" />
                    </div>
                  )}

                  {(() => {
                    const w = modal.imgWidth || 0;
                    const h = modal.imgHeight || 0;
                    const ratio = w / h;
                    const is169 = Math.abs(ratio - 16 / 9) <= 0.01;
                    const isMinRes = w >= 1920 && h >= 1080;
                    const isOptimal = w >= 2560 && h >= 1440;

                    let heroStatusText = "";
                    let heroValid = false;
                    if (!is169) {
                      heroStatusText = `${w} × ${h} — Invalid aspect ratio. Hero requires 16:9.`;
                    } else if (!isMinRes) {
                      heroStatusText = `${w} × ${h} — Resolution too low. Minimum is 1920 × 1080.`;
                    } else if (isOptimal) {
                      heroStatusText = `${w} × ${h} — Ready for Hero (Optimal)`;
                      heroValid = true;
                    } else {
                      heroStatusText = `${w} × ${h} — Valid Hero image`;
                      heroValid = true;
                    }

                    return (
                      <div className="space-y-2.5">
                        <div className={`p-3 border rounded-lg ${heroValid ? "bg-emerald-50 border-emerald-200" : "bg-rose-50 border-rose-200"}`}>
                          <p className={`font-semibold text-xs ${heroValid ? "text-emerald-800" : "text-rose-800"}`}>Hero Image Validation</p>
                          <p className={`text-xs mt-1 flex items-center gap-1 ${heroValid ? "text-emerald-700" : "text-rose-700"}`}>
                            {heroValid ? <Check className="w-3.5 h-3.5 inline shrink-0" /> : <X className="w-3.5 h-3.5 inline shrink-0" />}
                            <span>{heroStatusText}</span>
                          </p>
                          <p className="text-2xs text-slate-500 mt-1.5">Recommended: 2560 × 1440 px (16:9). Minimum: 1920 × 1080 px.</p>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <p className="font-semibold text-xs text-slate-900">Gallery / About</p>
                          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5 inline text-emerald-600 shrink-0" />
                            <span>{w} × {h} — Any dimension accepted.</span>
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {isGalleryFull && (
                    <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs font-medium border border-rose-200">
                      Gallery is full. Delete an existing image before adding a new one to the Gallery.
                    </div>
                  )}
                </div>
              )}
              {modal.type === "prompt" && (
                <input
                  type="text"
                  id="prompt-input"
                  defaultValue={modal.defaultValue}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      modal.onConfirm?.((e.target as HTMLInputElement).value);
                    }
                  }}
                />
              )}
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2.5">
              {modal.type === "upload_choice" ? (
                <>
                  <button
                    onClick={() => processUpload(modal.file!, "ABOUT")}
                    className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold cursor-pointer"
                  >
                    About
                  </button>
                  <button
                    onClick={() => processUpload(modal.file!, "HERO")}
                    disabled={
                      modal.imgWidth && modal.imgHeight
                        ? !(Math.abs(modal.imgWidth / modal.imgHeight - 16 / 9) <= 0.01 && modal.imgWidth >= 1920 && modal.imgHeight >= 1080)
                        : true
                    }
                    className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Hero
                  </button>
                  <button
                    onClick={() => processUpload(modal.file!, "GALLERY")}
                    disabled={isGalleryFull}
                    title={isGalleryFull ? "Gallery limit reached" : ""}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-xs font-semibold shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Gallery
                  </button>
                </>
              ) : (
                <>
                  {modal.type !== "alert" && (
                    <button
                      onClick={modal.onCancel || closeModal}
                      className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold cursor-pointer"
                    >
                      {modal.cancelText || "Cancel"}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (modal.type === "prompt") {
                        const input = document.getElementById(
                          "prompt-input",
                        ) as HTMLInputElement;
                        modal.onConfirm?.(input.value);
                      } else {
                        modal.onConfirm?.();
                      }
                    }}
                    className={`px-3.5 py-1.5 text-white rounded-lg transition-colors text-xs font-semibold shadow-2xs cursor-pointer ${
                      modal.type === "confirm" && modal.confirmText === "Delete"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-blue-600 hover:bg-blue-700"
                    }`}
                  >
                    {modal.confirmText || "OK"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Root Mobile Bottom Sheet for Image Options */}
      {(() => {
        const activeMobileAsset = media.find((a) => a.id === openDropdownId);
        if (!activeMobileAsset) return null;

        return (
          <div className="md:hidden fixed inset-0 z-[100] mobile-media-bottom-sheet animate-in fade-in duration-200">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
              onClick={() => setOpenDropdownId(null)}
              aria-hidden="true"
            />

            {/* Bottom Sheet Panel */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Image options"
              className="fixed inset-x-0 bottom-0 z-[101] bg-white rounded-t-2xl shadow-2xl p-4 flex flex-col animate-in slide-in-from-bottom duration-300 max-h-[85vh] overflow-y-auto border-t border-slate-200"
            >
              {/* Drag Handle & Header */}
              <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-100 mb-2">
                <div className="w-10 h-1 bg-slate-200 rounded-full mb-3" />
                <div className="w-full flex justify-between items-center">
                  <div className="min-w-0 pr-2">
                    <h3 className="font-semibold text-slate-900 text-sm truncate">
                      Image Options
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {activeMobileAsset.originalFilename}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenDropdownId(null)}
                    className="w-7 h-7 rounded-lg bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    aria-label="Close menu"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    const asset = activeMobileAsset;
                    setOpenDropdownId(null);
                    toggleActive(asset);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                >
                  {activeMobileAsset.isActive ? (
                    <EyeOff size={15} className="text-slate-400 shrink-0 stroke-[1.8]" />
                  ) : (
                    <Eye size={15} className="text-slate-400 shrink-0 stroke-[1.8]" />
                  )}
                  <span>{activeMobileAsset.isActive ? "Hide Image" : "Show Image"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const asset = activeMobileAsset;
                    setOpenDropdownId(null);
                    updateAltText(asset);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                >
                  <Edit2 size={15} className="text-slate-400 shrink-0 stroke-[1.8]" />
                  <span>Edit Alt Text</span>
                </button>

                {activeMobileAsset.usage === "HERO" && !activeMobileAsset.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = activeMobileAsset.id;
                      setOpenDropdownId(null);
                      handleSetHero(id);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                  >
                    <Star size={15} className="text-amber-500 shrink-0 stroke-[1.8]" />
                    <span>Set as Active Hero</span>
                  </button>
                )}

                {activeMobileAsset.usage === "ABOUT" && !activeMobileAsset.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = activeMobileAsset.id;
                      setOpenDropdownId(null);
                      handleSetAbout(id);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                  >
                    <Star size={15} className="text-purple-600 shrink-0 stroke-[1.8]" />
                    <span>Set as Active About</span>
                  </button>
                )}

                {activeMobileAsset.usage === "GALLERY" && activeMobileAsset.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      const asset = activeMobileAsset;
                      setOpenDropdownId(null);
                      toggleFeatured(asset);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                  >
                    <Star
                      size={15}
                      className={`shrink-0 stroke-[1.8] ${
                        activeMobileAsset.isFeatured ? "text-slate-400" : "text-amber-500"
                      }`}
                    />
                    <span>
                      {activeMobileAsset.isFeatured
                        ? "Remove from Homepage"
                        : "Feature on Homepage"}
                    </span>
                  </button>
                )}

                <div className="border-t border-slate-100 my-1"></div>

                <button
                  type="button"
                  onClick={() => {
                    const id = activeMobileAsset.id;
                    setOpenDropdownId(null);
                    handleDelete(id);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors border-0 cursor-pointer"
                >
                  <Trash2 size={15} className="shrink-0 stroke-[1.8]" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB
        actions={mobileActions}
        filters={mobileFilters}
        onResetAllFilters={() => {
          setFilter("ALL");
          setCurrentPage(1);
        }}
      />
    </div>
  );
}
