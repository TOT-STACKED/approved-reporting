import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // The Stacked Score widget runs on partners' own sites, which load its
        // fonts from here. Browsers block cross-site fonts without this header.
        source: "/score/fonts/:file*",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
      },
    ];
  },
};

export default nextConfig;
