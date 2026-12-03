"use client";

import React, { useMemo } from "react";

export function OfertaCta({
  baseHref,
  label,
  className,
}: {
  baseHref: string;
  label: string;
  className: string;
}) {
  const href = useMemo(() => {
    if (typeof window === "undefined") return baseHref;
    const search = window.location.search;
    if (!search) return baseHref;
    return `${baseHref}${baseHref.includes("?") ? "&" : "?"}${search.slice(1)}`;
  }, [baseHref]);

  return (
    <a href={href} className={className}>
      {label}
    </a>
  );
}
