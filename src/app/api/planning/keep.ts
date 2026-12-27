/** Vercel keeps a copy for an hour and then renews it behind the scenes, so a crowd of readers asks for few. */
export const KEEP = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
