import type { NextConfig } from "next";
import path from "path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.resolve(__dirname, "../.env") });

const nextConfig: NextConfig = {
  env: {
    EREGULATIONS_API_URL: process.env.EREGULATIONS_API_URL ?? "http://localhost:3000",
    EREGULATIONS_API_KEY: process.env.EREGULATIONS_API_KEY ?? "",
  },
};

export default nextConfig;
