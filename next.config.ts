import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@krausenbrew/brew-calc", "@krausenbrew/catalog"],
};

export default nextConfig;
