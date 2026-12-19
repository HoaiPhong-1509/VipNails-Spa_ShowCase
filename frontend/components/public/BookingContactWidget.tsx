import Image from "next/image";
import {
  FALLBACK_PHONE,
  FALLBACK_PHONE_DISPLAY,
  MESSENGER_URL,
  toTelHref,
} from "../../lib/constants/contact";

type BookingContactWidgetProps = {
  phone?: string | null;
};

const linkClassName =
  "relative flex h-12 w-12 items-center justify-center rounded-full bg-surface shadow-md transition-shadow duration-200 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none";

export function BookingContactWidget({ phone }: BookingContactWidgetProps) {
  const telHref = toTelHref(phone) || FALLBACK_PHONE;
  const phoneDisplay = phone?.trim() ? phone.trim() : FALLBACK_PHONE_DISPLAY;

  return (
    <div className="fixed right-6 bottom-24 z-30 flex flex-col gap-3 lg:bottom-6">
      <a
        href={MESSENGER_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with VIP Nails & Spa on Messenger (opens in a new tab)"
        className={linkClassName}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-accent/25 animate-ping motion-reduce:hidden"
        />
        <Image
          src="/images/contact/messenger.png"
          alt=""
          width={40}
          height={40}
          sizes="40px"
          className="relative h-10 w-10 rounded-full object-contain"
        />
      </a>

      <a
        href={`tel:${telHref}`}
        aria-label={`Call VIP Nails & Spa at ${phoneDisplay}`}
        className={linkClassName}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-accent/25 animate-ping motion-reduce:hidden"
        />
        <Image
          src="/images/contact/phone.png"
          alt=""
          width={40}
          height={40}
          sizes="40px"
          className="relative h-10 w-10 rounded-full object-contain"
        />
      </a>
    </div>
  );
}
