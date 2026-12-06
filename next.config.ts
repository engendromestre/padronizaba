import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  distDir: process.env.E2E_TEST ? ".next-e2e" : ".next",
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  reactCompiler: false,
}

export default nextConfig