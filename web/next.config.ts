import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () => [{ source: "/maya", destination: "/client/larkhall", permanent: false }],
};

export default nextConfig;
