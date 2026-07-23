import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['node-cron', 'nodemailer', 'firebase'],
  allowedDevOrigins: ['modulator-umbrella-viscous.ngrok-free.dev']
};

export default nextConfig;
