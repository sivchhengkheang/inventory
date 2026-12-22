import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async redirects() {
    return [
      {
        source: "/settings/stock-lists",
        destination: "/product",
        permanent: false,
      },
      {
        source: "/settings/locations",
        destination: "/locations",
        permanent: false,
      },
      {
        source: "/settings/team",
        destination: "/team",
        permanent: false,
      },
      {
        source: "/settings/audit",
        destination: "/audit-log",
        permanent: false,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
