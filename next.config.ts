import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

// What pages may load, and from where: this app and Razorpay Checkout only.
const contentSecurityPolicy = [
	"default-src 'self'",
	// Next.js puts its own small scripts inside each page, which needs 'unsafe-inline'. Development tools also need eval.
	`script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https://*.razorpay.com",
	"font-src 'self' data:",
	"connect-src 'self' https://*.razorpay.com",
	"frame-src https://*.razorpay.com",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self' https://*.razorpay.com",
	"frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
	serverExternalPackages: ["mssql", "msnodesqlv8"],
	poweredByHeader: false,
	// Lets a phone on the same Wi-Fi use `npm run dev`. Has no effect once built.
	allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
	headers: async () => [{
		source: "/:path*",
		headers: [
			{ key: "Content-Security-Policy", value: contentSecurityPolicy },
			{ key: "X-Content-Type-Options", value: "nosniff" },
			{ key: "X-Frame-Options", value: "DENY" },
			{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
			{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
			// Browsers ignore this on plain http, such as localhost.
			{ key: "Strict-Transport-Security", value: "max-age=31536000" },
		],
	}],
};

export default nextConfig;
