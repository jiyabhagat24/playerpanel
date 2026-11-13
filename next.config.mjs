/** @type {import('next').NextConfig} */
// NEXT_DIST_DIR lets a production build run beside a dev server without clobbering its cache.
export default { reactStrictMode: true, distDir: process.env.NEXT_DIST_DIR || ".next" };
