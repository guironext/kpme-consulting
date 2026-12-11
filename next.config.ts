import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    // Gestionnaire workspace URLs (`/gestionnaire/*`) map to the shared app pages.
    return {
      afterFiles: [
        { source: "/gestionnaire/salarie", destination: "/employees" },
        { source: "/gestionnaire/salarie/nouveau", destination: "/employees/new" },
        { source: "/gestionnaire/salarie/import", destination: "/employees/import" },
        { source: "/gestionnaire/salarie/:id/edit", destination: "/employees/:id/edit" },
        { source: "/gestionnaire/salarie/:id", destination: "/employees/:id" },
        { source: "/gestionnaire/paie", destination: "/payroll" },
        { source: "/gestionnaire/paie/:periodId/payslips/:payslipId", destination: "/payroll/:periodId/payslips/:payslipId" },
        { source: "/gestionnaire/paie/:periodId/variables", destination: "/payroll/:periodId/variables" },
        { source: "/gestionnaire/paie/:periodId/livre", destination: "/payroll/:periodId/livre" },
        { source: "/gestionnaire/paie/:periodId", destination: "/payroll/:periodId" },
        { source: "/gestionnaire/parametres", destination: "/settings" },
        { source: "/gestionnaire/parametres/:path*", destination: "/settings/:path*" },
        { source: "/gestionnaire/audit", destination: "/audit" },
        { source: "/gestionnaire/mes-bulletins", destination: "/employee" },
      ],
    };
  },
};

export default nextConfig;
