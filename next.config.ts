import path from "path";
import { fileURLToPath } from "url";
import type { NextConfig } from "next";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit", "jspdf", "fflate"],
  allowedDevOrigins: ['100.85.88.114'],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
