import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Showcase } from "./showcase";

export const metadata: Metadata = { title: "سیستم طراحی" };

/** Internal visual-QA page for the component library. Not available in production. */
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Showcase />;
}
