/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: { pathNot: "^node_modules" },
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "no-dev-dependency-from-src",
      severity: "error",
      from: { path: "^src" },
      to: { dependencyTypes: ["npm-dev"] },
    },
    {
      name: "no-persistence-outside-adapters",
      comment:
        "Drizzle and the schema stay in src/db and feature adapters. Auth is the sanctioned exception.",
      severity: "error",
      from: {
        path: "^src/(app|components|features|lib|worker)/",
        pathNot: [
          "^src/lib/auth\\.ts$",
          "^src/features/[^/]+/adapters/",
        ],
      },
      to: { path: "^(src/db|node_modules/drizzle-orm)" },
    },
    {
      name: "domain-is-pure",
      severity: "error",
      from: { path: "^src/features/[^/]+/domain/" },
      to: {
        path: [
          "^node_modules/(react|react-dom|next|effect|drizzle-orm)",
          "^src/(app|components|db|effect|composition)/",
          "^src/features/[^/]+/(application|adapters|ui)/",
        ],
      },
    },
    {
      name: "application-is-framework-free",
      severity: "error",
      from: { path: "^src/features/[^/]+/application/" },
      to: {
        path: [
          "^node_modules/(react|react-dom|next|drizzle-orm)",
          "^node:fs",
          "^src/(app|components|db|composition)/",
          "^src/features/[^/]+/(adapters|ui)/",
        ],
      },
    },
    {
      name: "ui-does-not-reach-persistence",
      severity: "error",
      from: { path: "^(src/app|src/components|src/features/[^/]+/ui)/" },
      to: {
        path: [
          "^src/features/[^/]+/adapters/",
          "^src/db/",
          "^node_modules/drizzle-orm",
        ],
      },
    },
    {
      name: "only-composition-wires-adapters",
      severity: "error",
      from: {
        path: "^(src/app|src/components|src/features|src/effect|src/lib|src/worker)/",
        pathNot: "^src/features/[^/]+/adapters/",
      },
      to: { path: "^src/features/[^/]+/adapters/" },
    },
    {
      name: "cross-feature-via-public-index",
      severity: "error",
      from: { path: "^src/features/([^/]+)/" },
      to: {
        path: "^src/features/([^/]+)/",
        pathNot: [
          "^src/features/$1/",
          "^src/features/[^/]+/index\\.ts$",
        ],
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: {
      path: "(^|/)(node_modules|\\.next|\\.features-gen|test-results|playwright-report|coverage|drizzle)/",
    },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
