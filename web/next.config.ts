import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () => [{ source: "/maya", destination: "/client/larkhall", permanent: false }],
  // The open demo's engine output, read from disk at request time (#496): public/ is not in a function's bundle.
  outputFileTracingIncludes: { "/api/clients/[client]/[file]": ["./public/data/**/*"] },
};

export default nextConfig;
