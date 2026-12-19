"use client";

import { useSyncExternalStore } from "react";
import {
  NotificationCenter as ArcNotificationCenter,
  NotificationList as ArcNotificationList,
  type NotificationCenterProps as ArcNotificationCenterProps,
  type NotificationListProps as ArcNotificationListProps,
  type NotificationItem as ArcNotificationItem,
} from "../arc/notification-center/notification-center";
import styles from "./NotificationCenter.module.css";

export type NotificationCenterItem = ArcNotificationItem;
export type NotificationCenterProps = ArcNotificationCenterProps;
export type NotificationListProps = ArcNotificationListProps;

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function subscribeMobile(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getMobileSnapshot() {
  return typeof window !== "undefined" && window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getMobileServerSnapshot() {
  return false;
}

export function NotificationCenter({
  panelClassName = "",
  collisionPadding,
  ...props
}: NotificationCenterProps) {
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    getMobileSnapshot,
    getMobileServerSnapshot,
  );
  const resolvedCollisionPadding =
    collisionPadding ?? (isMobile ? { top: 12, bottom: 12, left: 0, right: 0 } : 12);
  const mergedPanelClassName = [styles.fullWidthMobile, panelClassName]
    .filter(Boolean)
    .join(" ");

  return (
    <span className="arc-ui inline-flex items-center">
      <ArcNotificationCenter
        {...props}
        collisionPadding={resolvedCollisionPadding}
        panelClassName={mergedPanelClassName}
      />
    </span>
  );
}

export function NotificationList({
  inline = true,
  ...props
}: NotificationListProps) {
  return (
    <div className="arc-ui w-full min-w-0">
      <ArcNotificationList {...props} inline={inline} />
    </div>
  );
}
