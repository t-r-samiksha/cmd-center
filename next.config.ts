import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['node-cron', 'nodemailer', 'firebase']
};

export default nextConfig;
