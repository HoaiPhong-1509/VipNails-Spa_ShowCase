export type AdminServiceDisplayItem = {
  serviceNameSnapshot?: string;
  serviceName?: string;
  variantName?: string | null;
  categoryName?: string | null;
};

/**
 * Formats an appointment service with category and variant when available.
 */
export function formatAdminServiceLabel(svc: AdminServiceDisplayItem): string {
  if (svc.serviceName) {
    const trimmedName = svc.serviceName.trim();
    const trimmedVariant = svc.variantName?.trim();
    let label = trimmedName;
    if (
      trimmedVariant &&
      !label.toLowerCase().includes(`(${trimmedVariant.toLowerCase()})`)
    ) {
      label = `${label} (${trimmedVariant})`;
    }
    const trimmedCategory = svc.categoryName?.trim();
    if (
      trimmedCategory &&
      !label.toLowerCase().startsWith(`${trimmedCategory.toLowerCase()} ·`) &&
      !label.toLowerCase().startsWith(`${trimmedCategory.toLowerCase()} -`)
    ) {
      label = `${trimmedCategory} · ${label}`;
    }
    return label;
  }

  return svc.serviceNameSnapshot || 'Service';
}

/**
 * Resolves pure service duration in minutes (excluding scheduling buffer).
 */
export function getServiceDurationMinutes(params: {
  durationSnapshot?: number;
  totalDuration?: number;
  serviceDuration?: number;
}): number {
  if (typeof params.serviceDuration === 'number') {
    return params.serviceDuration;
  }

  return params.durationSnapshot ?? params.totalDuration ?? 0;
}

/**
 * Groups services by categoryName while preserving first-seen category order.
 */
export function groupServicesByCategory<
  T extends { categoryName?: string | null },
>(services: T[]): Array<{ categoryName: string | null; items: T[] }> {
  const groups: Array<{ categoryName: string | null; items: T[] }> = [];
  const indexMap = new Map<string, number>();

  for (const svc of services) {
    const trimmed = svc.categoryName?.trim() || null;
    const key = trimmed ?? '__none__';
    const existingIdx = indexMap.get(key);
    if (existingIdx !== undefined) {
      groups[existingIdx].items.push(svc);
    } else {
      indexMap.set(key, groups.length);
      groups.push({ categoryName: trimmed, items: [svc] });
    }
  }

  return groups;
}
