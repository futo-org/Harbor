import { useGlobalSearchParams, usePathname, useSegments } from 'expo-router';

/** The current path with its query, e.g. for `returnTo`. */
export function useCurrentHref(): string {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const segments: string[] = useSegments();

  // Path params are in the pathname already
  const pathParams = new Set(
    segments.map((segment) => /^\[(?:\.\.\.)?(.+)\]$/.exec(segment)?.[1]),
  );

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (pathParams.has(key) || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      query.append(key, item);
    }
  }

  const search = query.toString();
  return search ? `${pathname}?${search}` : pathname;
}
