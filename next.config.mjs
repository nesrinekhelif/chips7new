const production = process.env.NODE_ENV === "production";

// Origines MinIO / S3 (fichiers, aperçus, URLs signées) autorisées pour img/connect/frame
const origineStockage = [process.env.MINIO_PUBLIC_ENDPOINT, process.env.MINIO_ENDPOINT, process.env.S3_ENDPOINT_URL]
  .filter(Boolean)
  .map((u) => {
    try {
      return new URL(u).origin;
    } catch {
      return null;
    }
  })
  .filter(Boolean);
const stockage = ["http://localhost:9000", ...origineStockage].join(" ");

// 'unsafe-inline' : scripts d'amorçage de Next et styles de Tailwind/Radix ; 'unsafe-eval' seulement en développement (React refresh)
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${stockage}`,
  "font-src 'self' data:",
  `connect-src 'self' ${stockage}${production ? "" : " ws: wss:"}`,
  `frame-src 'self' blob: ${stockage}`,
  // Le lecteur PDF de Chrome est un plugin soumis à object-src : 'none' l'affiche « Ce contenu est bloqué »
  // dans l'aperçu (iframe blob:, qui hérite de cette CSP) et sur les PDF servis par l'API
  "object-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const entetesSecurite = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(production
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg", "bcryptjs", "exceljs"],
  },
  async headers() {
    return [{ source: "/:path*", headers: entetesSecurite }];
  },
  // L'application a déménagé sous /app : on redirige les anciennes adresses (favoris)
  async redirects() {
    const anciennes = [
      "login", "commandes", "kanban", "clients", "devis", "articles",
      "finances", "analyse", "processus", "import", "utilisateurs",
    ];
    return anciennes.flatMap((p) => [
      { source: `/${p}`, destination: `/app/${p}`, permanent: false },
      { source: `/${p}/:path*`, destination: `/app/${p}/:path*`, permanent: false },
    ]);
  },
  images: {
    remotePatterns: [{ protocol: "http", hostname: "localhost", port: "9000" }],
  },
};

export default nextConfig;
