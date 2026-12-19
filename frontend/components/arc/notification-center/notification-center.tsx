"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, useEffect, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useIsPresent, useMotionValue, useReducedMotion, type AnimationPlaybackControls, type HTMLMotionProps, type TargetAndTransition, type Transition, type Variants } from "motion/react";
import { ArrowUpRight, Bell, Check, CheckCheck, CircleCheck, CircleDot, Loader2, MessageCircle, ShieldAlert, TriangleAlert, X } from "lucide-react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { motionTokens } from "../lib/motion-tokens";
import styles from "./notification-center.module.css";

export interface NotificationItem {
  id: string;
  title: string;
  description?: string;
  time: string;
  timeTitle?: string;
  read?: boolean;
  tone?: "info" | "success" | "warning" | "danger";
  categoryLabel?: string;
}

export interface NotificationListProps {
  notifications: NotificationItem[];
  allItemsCount?: number;
  view?: View;
  isLoading?: boolean;
  isBulk?: boolean;
  expandedId?: string | null;
  onExpandedIdChange?: (id: string | null) => void;
  onMarkRead?: (notification: NotificationItem) => void;
  onSelect?: (notification: NotificationItem) => void;
  onReadChange?: (notification: NotificationItem, read: boolean) => void;
  onDismiss?: (notification: NotificationItem) => void;
  onShowAll?: () => void;
  ariaLabel?: string;
  inline?: boolean;
  hideEmptyState?: boolean;
  itemRefs?: MutableRefObject<Map<string, HTMLButtonElement>>;
}

export interface NotificationCenterProps {
  notifications: NotificationItem[];
  unreadCount?: number;
  label?: string;
  onMarkRead?: (notification: NotificationItem) => void;
  onMarkAllRead?: () => void;
  onSelect?: (notification: NotificationItem) => void;
  onReadChange?: (notification: NotificationItem, read: boolean) => void;
  onDismiss?: (notification: NotificationItem) => void;
  isLoading?: boolean;
  isMarkingAll?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  avoidCollisions?: boolean;
  collisionPadding?: number | Partial<Record<"top" | "right" | "bottom" | "left", number>>;
  align?: "start" | "center" | "end";
  headerActions?: ReactNode;
  footer?: ReactNode;
  panelClassName?: string;
  triggerClassName?: string;
  triggerActive?: boolean;
}

type View = "all" | "unread";

const enter: Transition = { duration: motionTokens.duration.standard, ease: [...motionTokens.ease.enter] };
const exitFast: Transition = { duration: motionTokens.duration.exit, ease: [...motionTokens.ease.standard] };
const instant: Transition = { duration: 0 };
const textIn: TargetAndTransition = { opacity: 0, y: "0.3em", filter: `blur(${motionTokens.blur.soft}px)` };
const textOut: TargetAndTransition = { opacity: 0, y: "-0.3em", filter: `blur(${motionTokens.blur.subtle}px)`, transition: exitFast };
const iconIn: TargetAndTransition = { opacity: 0, scale: .6, filter: `blur(${motionTokens.blur.subtle}px)` };
const shown: TargetAndTransition = { opacity: 1, y: "0em", scale: 1, filter: "blur(0px)" };
const fadeOut: TargetAndTransition = { opacity: 0, transition: { duration: motionTokens.duration.instant } };
/** Bulk actions cascade down the list, capped so the whole sweep stays under a quarter second. */
const cascade = (index: number) => Math.min(index * motionTokens.stagger.item, motionTokens.duration.standard);

/** Outgoing copies are hidden from assistive tech while they fade, so live text reads only the current value. */
function Swap(props: HTMLMotionProps<"span">) {
  const present = useIsPresent();
  return <motion.span {...props} aria-hidden={present ? props["aria-hidden"] : true} />;
}

function SwapText({ children, reduce }: { children: string; reduce: boolean | null }) {
  return <span className={styles.swap}><AnimatePresence mode="popLayout" initial={false}><Swap key={children} className={styles.swapLine} initial={reduce ? { opacity: 0 } : textIn} animate={shown} exit={reduce ? fadeOut : textOut} transition={reduce ? instant : enter}>{children}</Swap></AnimatePresence></span>;
}

const rollVariants: Variants = {
  enter: (direction: number) => ({ opacity: 0, y: direction >= 0 ? "0.7em" : "-0.7em", filter: `blur(${motionTokens.blur.subtle}px)` }),
  center: { opacity: 1, y: "0em", filter: "blur(0px)" },
  exit: (direction: number) => ({ opacity: 0, y: direction >= 0 ? "-0.7em" : "0.7em", filter: `blur(${motionTokens.blur.subtle}px)`, transition: exitFast }),
};

/** Counts roll like an odometer: a higher number rises from below, a lower one drops from above. */
function RollingCount({ value, display = String(value), reduce }: { value: number; display?: string; reduce: boolean | null }) {
  const [previous, setPrevious] = useState(value);
  const [direction, setDirection] = useState(0);
  if (value !== previous) { setDirection(value > previous ? 1 : -1); setPrevious(value); }
  return <span className={styles.roll}><AnimatePresence mode="popLayout" initial={false} custom={direction}>
    <Swap key={display} className={styles.rollValue} custom={direction} variants={reduce ? undefined : rollVariants} initial={reduce ? { opacity: 0 } : "enter"} animate={reduce ? { opacity: 1 } : "center"} exit={reduce ? fadeOut : "exit"} transition={reduce ? instant : { y: motionTokens.spring.snappy, opacity: exitFast, filter: exitFast }}>{display}</Swap>
  </AnimatePresence></span>;
}

/** Follows the width of its content. After `morphKey` changes the width springs from the old size to the new one, then returns to auto, so a longer label grows the control instead of snapping it. */
function MorphWidth({ reduce, morphKey, children }: { reduce: boolean | null; morphKey: string; children: ReactNode }) {
  const frame = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const width = useMotionValue<number | "auto">("auto");
  const changedAt = useRef(0);
  useLayoutEffect(() => { changedAt.current = performance.now(); }, [morphKey]);
  useEffect(() => {
    const node = content.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    let last: number | undefined;
    let controls: AnimationPlaybackControls | undefined;
    const settle = () => { width.jump("auto"); if (frame.current) frame.current.style.width = "auto"; };
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const next = entry.borderBoxSize?.[0]?.inlineSize ?? node.offsetWidth;
      const current = width.get();
      const from = typeof current === "number" ? current : last;
      last = next;
      controls?.stop();
      if (reduce || from === undefined || from === next || performance.now() - changedAt.current > 120) return settle();
      // Pin the old width before this frame paints, then spring to the new one.
      if (frame.current) frame.current.style.width = `${from}px`;
      controls = animate(width, [from, next], { ...motionTokens.spring.morph, onComplete: settle });
    });
    observer.observe(node);
    return () => { observer.disconnect(); controls?.stop(); };
  }, [width, reduce]);
  return <motion.span ref={frame} className={styles.morph} style={{ width }}><span ref={content} className={styles.morphContent}>{children}</span></motion.span>;
}

function NotificationVisual({ item }: { item: NotificationItem }) {
  return <span className={[styles.eventIcon, styles[item.tone ?? "info"]].join(" ")} aria-hidden="true">
    {item.tone === "danger" ? <ShieldAlert size={17} strokeWidth={1.75} /> : item.tone === "warning" ? <TriangleAlert size={17} strokeWidth={1.75} /> : item.tone === "success" ? <CircleCheck size={17} strokeWidth={1.75} /> : <MessageCircle size={17} strokeWidth={1.75} />}
  </span>;
}

export function NotificationList({
  notifications,
  allItemsCount = notifications.length,
  view = "all",
  isLoading = false,
  isBulk = false,
  expandedId: controlledExpandedId,
  onExpandedIdChange,
  onMarkRead,
  onSelect,
  onReadChange,
  onDismiss,
  onShowAll,
  ariaLabel,
  inline = false,
  hideEmptyState = false,
  itemRefs: externalItemRefs,
}: NotificationListProps) {
  const reduce = useReducedMotion();
  const [internalExpandedId, setInternalExpandedId] = useState<string | null>(null);
  const fallbackRefs = useRef(new Map<string, HTMLButtonElement>());
  const itemRefs = externalItemRefs ?? fallbackRefs;
  const expandedId = controlledExpandedId !== undefined ? controlledExpandedId : internalExpandedId;
  const setExpandedId = (updater: string | null | ((current: string | null) => string | null)) => {
    const next = typeof updater === "function" ? updater(expandedId) : updater;
    if (controlledExpandedId === undefined) setInternalExpandedId(next);
    onExpandedIdChange?.(next);
  };
  const canToggleRead = Boolean(onReadChange || onMarkRead);
  const height: Transition = reduce ? instant : { height: motionTokens.spring.smooth, opacity: enter };

  function handleMarkRead(item: NotificationItem) {
    if (onReadChange) {
      const next = !item.read;
      if (next && view === "unread") {
        setExpandedId(null);
      }
      onReadChange(item, next);
      return;
    }
    if (!item.read && onMarkRead) {
      if (view === "unread") {
        setExpandedId(null);
      }
      onMarkRead(item);
    }
  }

  return (
    <div
      className={inline ? styles.inlineList : styles.list}
      role="list"
      aria-label={ariaLabel ?? (view === "all" ? "All notifications" : "Unread notifications")}
    >
      {isLoading ? (
        <div className={styles.loading}>
          <Loader2 size={20} className={styles.spinner} aria-hidden="true" />
          <span>Loading notifications...</span>
        </div>
      ) : (
        <AnimatePresence initial={false} custom={isBulk}>
          {notifications.map((item, index) => <motion.div key={item.id} role="listitem" className={styles.row} custom={isBulk}
            variants={{ exit: (bulkFlag: boolean) => reduce ? fadeOut : { height: 0, opacity: 0, transition: { height: { ...motionTokens.spring.smooth, delay: bulkFlag ? cascade(index) : 0 }, opacity: { ...exitFast, delay: bulkFlag ? cascade(index) : 0 } } } }}
            initial={reduce ? { opacity: 0 } : { height: 0 }} animate={{ height: "auto", opacity: 1 }} exit="exit" transition={height}>
            <article className={[styles.item, item.read ? styles.itemRead : "", expandedId === item.id ? styles.itemExpanded : ""].filter(Boolean).join(" ")} style={{ "--index": Math.min(index, 7) } as CSSProperties}>
              <div className={styles.itemMain}>
                <NotificationVisual item={item} />
                <button ref={(node) => { if (node) itemRefs.current.set(item.id, node); else itemRefs.current.delete(item.id); }} type="button" className={styles.itemToggle} aria-expanded={expandedId === item.id} aria-label={`${item.title}${item.read ? "" : ", unread"}. ${expandedId === item.id ? "Hide details" : "Show details"}`} onClick={() => setExpandedId((current) => current === item.id ? null : item.id)}>
                  <span className={styles.itemTitle}>
                    <strong>{item.title}</strong>
                    {item.categoryLabel ? <span className={styles.categoryTag}>{item.categoryLabel}</span> : null}
                    <AnimatePresence initial={false} custom={isBulk}>{!item.read && <motion.span key="dot" className={styles.unreadDot} aria-hidden="true" custom={isBulk}
                      variants={{ exit: (bulkFlag: boolean) => reduce ? fadeOut : { opacity: 0, scale: .7, transition: { ...exitFast, delay: bulkFlag ? cascade(index) : 0 } } }}
                      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: .7 }} animate={{ opacity: 1, scale: 1 }} exit="exit" transition={reduce ? instant : motionTokens.spring.snappy} />}</AnimatePresence>
                  </span>
                  {expandedId !== item.id && (
                    <span className={styles.itemPreview}>{item.description ?? "View update details"}</span>
                  )}
                </button>
                <time className={styles.time} title={item.timeTitle}>{item.time}</time>
              </div>
              <AnimatePresence initial={false}>
                {expandedId === item.id && <motion.div className={styles.details} initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reduce ? fadeOut : { height: 0, opacity: 0, transition: { height: motionTokens.spring.smooth, opacity: exitFast } }} transition={height}>
                  <p>{item.description ?? "This update is ready to review."}</p>
                  <div className={styles.itemActions}>
                    {onSelect && (
                      <button type="button" onClick={() => onSelect(item)}>
                        <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>View details</span>
                      </button>
                    )}
                    {canToggleRead && (!item.read || onReadChange) && (
                      <button type="button" onClick={() => handleMarkRead(item)}><MorphWidth reduce={reduce} morphKey={item.read ? "read" : "unread"}>
                        <span className={styles.actionIcon}><AnimatePresence mode="popLayout" initial={false}><Swap key={item.read ? "unread" : "read"} className={styles.actionGlyph} initial={reduce ? { opacity: 0 } : iconIn} animate={shown} exit={reduce ? fadeOut : { ...iconIn, transition: exitFast }} transition={reduce ? instant : motionTokens.spring.snappy}>{item.read ? <CircleDot size={14} strokeWidth={1.75} aria-hidden="true" /> : <Check size={14} strokeWidth={1.75} aria-hidden="true" />}</Swap></AnimatePresence></span>
                        <SwapText reduce={reduce}>{item.read ? "Mark unread" : "Mark read"}</SwapText>
                      </MorphWidth></button>
                    )}
                    {onDismiss && <button type="button" onClick={() => { setExpandedId(null); onDismiss(item); }}><X size={14} strokeWidth={1.75} aria-hidden="true" />Dismiss</button>}
                  </div>
                </motion.div>}
              </AnimatePresence>
            </article>
          </motion.div>)}
          {!hideEmptyState && notifications.length === 0 && <motion.div key="empty" className={styles.emptyFrame} initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reduce ? fadeOut : { height: 0, opacity: 0, transition: { height: motionTokens.spring.smooth, opacity: exitFast } }} transition={reduce ? instant : { height: { ...motionTokens.spring.smooth, delay: isBulk ? cascade(3) : 0 }, opacity: { ...enter, delay: motionTokens.duration.fast } }}>
            <motion.div className={styles.empty} initial={reduce ? false : { y: 6 }} animate={{ y: 0 }} transition={reduce ? instant : { ...enter, delay: motionTokens.duration.fast }}><CircleCheck size={24} strokeWidth={1.5} aria-hidden="true" /><strong><SwapText reduce={reduce}>{view === "unread" ? "Nothing unread" : "All caught up"}</SwapText></strong><p><SwapText reduce={reduce}>{view === "unread" ? "You’ve seen every update." : "New bookings, security alerts, and updates will appear here."}</SwapText></p>{view === "unread" && allItemsCount > 0 && onShowAll && <button type="button" onClick={onShowAll}>View all updates</button>}</motion.div>
          </motion.div>}
        </AnimatePresence>
      )}
    </div>
  );
}

export function NotificationCenter({
  notifications,
  unreadCount: unreadCountProp,
  label = "Notifications",
  onMarkRead,
  onMarkAllRead,
  onSelect,
  onReadChange,
  onDismiss,
  isLoading = false,
  isMarkingAll = false,
  open,
  onOpenChange,
  avoidCollisions = true,
  collisionPadding = 12,
  align = "end",
  headerActions,
  footer,
  panelClassName = "",
  triggerClassName = "",
  triggerActive = false,
}: NotificationCenterProps) {
  const reduce = useReducedMotion();
  const layoutId = useId();
  const [internalOpen, setInternalOpen] = useState(false);
  const [view, setView] = useState<View>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const allTabRef = useRef<HTMLButtonElement>(null);
  const unreadTabRef = useRef<HTMLButtonElement>(null);
  const isOpen = open ?? internalOpen;

  const computedUnread = useMemo(() => notifications.filter((item) => !item.read).length, [notifications]);
  const unreadCount = unreadCountProp ?? computedUnread;
  const readCount = Math.max(0, notifications.length - computedUnread);
  const visible = useMemo(() => (view === "unread" ? notifications.filter((item) => !item.read) : notifications), [notifications, view]);
  const summary = unreadCount ? `${unreadCount} update${unreadCount === 1 ? "" : "s"} waiting for you` : "All caught up";
  const canMarkAll = unreadCount > 0 && Boolean(onMarkAllRead || onReadChange);

  function setOpen(next: boolean) {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  }

  function handleMarkRead(item: NotificationItem) {
    if (onReadChange) {
      const next = !item.read;
      if (next && view === "unread") {
        const index = visible.findIndex((entry) => entry.id === item.id);
        const nextId = visible[index + 1]?.id ?? visible[index - 1]?.id;
        requestAnimationFrame(() => nextId ? itemRefs.current.get(nextId)?.focus() : unreadTabRef.current?.focus());
        setExpandedId(null);
      }
      setBulk(false);
      onReadChange(item, next);
      return;
    }
    if (!item.read && onMarkRead) {
      setBulk(false);
      if (view === "unread") {
        setExpandedId(null);
      }
      onMarkRead(item);
    }
  }

  function handleMarkAllRead() {
    if (onMarkAllRead) {
      setBulk(true);
      setExpandedId(null);
      onMarkAllRead();
      requestAnimationFrame(() => (view === "unread" ? unreadTabRef : allTabRef).current?.focus());
      return;
    }
    if (onReadChange) {
      notifications.filter((item) => !item.read).forEach((item) => onReadChange(item, true));
      setBulk(true);
      setExpandedId(null);
      requestAnimationFrame(() => (view === "unread" ? unreadTabRef : allTabRef).current?.focus());
    }
  }

  function dismiss(item: NotificationItem) {
    const index = visible.findIndex((entry) => entry.id === item.id);
    const nextId = visible[index + 1]?.id ?? visible[index - 1]?.id;
    requestAnimationFrame(() => nextId ? itemRefs.current.get(nextId)?.focus() : unreadTabRef.current?.focus());
    setBulk(false);
    if (expandedId === item.id) setExpandedId(null);
    onDismiss?.(item);
  }

  function clearRead() {
    notifications.filter((item) => item.read).forEach((item) => onDismiss?.(item));
    setBulk(true);
    requestAnimationFrame(() => allTabRef.current?.focus());
  }

  const height: Transition = reduce ? instant : { height: motionTokens.spring.smooth, opacity: enter };

  return <PopoverPrimitive.Root open={isOpen} onOpenChange={setOpen}>
    <PopoverPrimitive.Trigger asChild>
      {/* The trigger anchors the panel, so it gives press feedback with color only; scaling it would shift the panel. */}
      <button
        className={[styles.trigger, triggerClassName].filter(Boolean).join(" ")}
        type="button"
        data-active={triggerActive ? "true" : undefined}
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Notifications & alert settings"
      >
        <motion.span animate={{ rotate: isOpen && !reduce ? -12 : 0 }} transition={reduce ? instant : motionTokens.spring.snappy}><Bell size={18} strokeWidth={1.8} aria-hidden="true" /></motion.span>
        <AnimatePresence initial={false}>{unreadCount > 0 && <motion.span key="badge" className={styles.badge} aria-hidden="true" initial={reduce ? { opacity: 0 } : { opacity: 0, scale: .6 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? fadeOut : { opacity: 0, scale: .6, transition: exitFast }} transition={reduce ? instant : motionTokens.spring.snappy}><RollingCount value={unreadCount} display={unreadCount > 99 ? "99+" : String(unreadCount)} reduce={reduce} /></motion.span>}</AnimatePresence>
      </button>
    </PopoverPrimitive.Trigger>
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content className={["arc-ui", panelClassName, styles.panel].filter(Boolean).join(" ")} align={align} side="bottom" sideOffset={10} collisionPadding={collisionPadding} avoidCollisions={avoidCollisions} aria-label={label}>
        <div className={styles.header}>
          <div className={styles.headerMain}>
            <div className={styles.heading}><h2>{label}</h2><span className={styles.count}><RollingCount value={unreadCount} display={unreadCount > 99 ? "99+" : String(unreadCount)} reduce={reduce} /></span></div>
            <p aria-live="polite"><SwapText reduce={reduce}>{summary}</SwapText></p>
          </div>
          <div className={styles.headerActions}>
            {headerActions}
            <PopoverPrimitive.Close className={styles.close} aria-label="Close notifications"><X size={16} strokeWidth={1.75} aria-hidden="true" /></PopoverPrimitive.Close>
          </div>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.viewSwitch} role="group" aria-label="Show notifications">
            {(["all", "unread"] as const).map((next) => <button key={next} ref={next === "unread" ? unreadTabRef : allTabRef} type="button" className={view === next ? styles.viewActive : undefined} aria-pressed={view === next} onClick={() => { setBulk(false); setView(next); setExpandedId(null); }}>{view === next && <motion.span className={styles.viewHighlight} layoutId={`${layoutId}-view`} transition={reduce ? instant : motionTokens.spring.morph} />}<span>{next === "all" ? "All" : "Unread"}</span></button>)}
          </div>
          <AnimatePresence initial={false}>{canMarkAll && <motion.button key="mark-all" type="button" disabled={isMarkingAll} className={styles.markAll} onClick={handleMarkAllRead} initial={reduce ? { opacity: 0 } : { opacity: 0, filter: `blur(${motionTokens.blur.subtle}px)` }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={reduce ? fadeOut : { opacity: 0, filter: `blur(${motionTokens.blur.subtle}px)`, transition: exitFast }} transition={reduce ? instant : enter}><CheckCheck size={15} strokeWidth={1.75} aria-hidden="true" /><span>Mark read</span></motion.button>}</AnimatePresence>
        </div>

        {/* Rows collapse their own height on the way out, so the list and the panel close the gap together. */}
        <NotificationList
          notifications={visible}
          allItemsCount={notifications.length}
          view={view}
          isLoading={isLoading}
          isBulk={bulk}
          expandedId={expandedId}
          onExpandedIdChange={setExpandedId}
          itemRefs={itemRefs}
          onSelect={onSelect}
          onMarkRead={(item) => handleMarkRead(item)}
          onReadChange={onReadChange ? (item) => handleMarkRead(item) : undefined}
          onDismiss={onDismiss ? (item) => dismiss(item) : undefined}
          onShowAll={() => {
            setBulk(false);
            setView("all");
          }}
        />

        <AnimatePresence initial={false}>
          {(footer || (onDismiss && readCount > 0)) && (
            <motion.div key="footer" className={styles.footerFrame} initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reduce ? fadeOut : { height: 0, opacity: 0, transition: { height: motionTokens.spring.smooth, opacity: exitFast } }} transition={height}>
              <div className={styles.footer}>
                {footer ? <div className={styles.footerSlot}>{footer}</div> : null}
                {onDismiss && readCount > 0 ? (
                  <>
                    {!footer && <span><RollingCount value={readCount} reduce={reduce} /> read</span>}
                    <button type="button" onClick={clearRead}>Clear read</button>
                  </>
                ) : null}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  </PopoverPrimitive.Root>;
}

export default NotificationCenter;
