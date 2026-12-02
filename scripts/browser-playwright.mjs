// Optional development tooling. The application and release test suite use no packages.
export const { chromium, webkit } = await import(process.env.ALANBLOX_PLAYWRIGHT || "playwright");
