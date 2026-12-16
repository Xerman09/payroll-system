// @ts-check

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["pdfkit", "jspdf", "fflate"],
  allowedDevOrigins: ['100.85.88.114'],
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    turbopackFileSystemCacheForDev: false,
    optimizePackageImports: ["lucide-react", "date-fns", "recharts", "framer-motion"],
  },
};

export default nextConfig;
