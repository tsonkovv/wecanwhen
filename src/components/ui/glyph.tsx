import type { ComponentType, SVGProps } from "react";
import { Icon, type IconName } from "@/components/Icon";

/**
 * The WeCanWhen line icons as SVG components for Astryx's <Icon icon={...}>,
 * Button/IconButton icons and input start icons. Astryx sizes and colours them;
 * one component per name, created once.
 */
const cache = new Map<IconName, ComponentType<SVGProps<SVGSVGElement>>>();
export function glyph(name: IconName): ComponentType<SVGProps<SVGSVGElement>> {
  let c = cache.get(name);
  if (!c) {
    const G = (p: SVGProps<SVGSVGElement>) => <Icon width="1em" height="1em" {...p} name={name} />;
    G.displayName = `Glyph(${name})`;
    cache.set(name, G);
    c = G;
  }
  return c;
}
