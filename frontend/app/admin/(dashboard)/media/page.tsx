import { Metadata } from "next";
import MediaLibraryClient from "./MediaLibraryClient";

export const metadata: Metadata = {
  title: "Media Library | VIP Nails & Spa Admin",
};

export default function MediaPage() {
  return <MediaLibraryClient />;
}
