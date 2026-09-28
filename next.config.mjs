/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "bcryptjs", "xlsx"],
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
