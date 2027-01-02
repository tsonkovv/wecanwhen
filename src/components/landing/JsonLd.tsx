import type { Metadata } from "next";
import { searchPageGraph, type Graph, type SearchPath } from "@/lib/site/structuredData";

/** Structured data in the page (WCW-264). "<" is escaped, so no text can close the tag. */
export function JsonLd({ data }: { data: Graph }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** The same for a search page, from its own metadata. */
export function SearchPageJsonLd({ path, metadata }: { path: SearchPath; metadata: Metadata }) {
  return <JsonLd data={searchPageGraph(path, metadata)} />;
}
