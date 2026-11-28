import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const AUTH_HANDLER = "src/app/api/auth/[...all]/route.ts";

describe("delivery boundaries", () => {
  it("keeps runEffect out of server action files", () => {
    const offenders = sourceFiles("src/app")
      .filter((file) => file.endsWith("/actions.ts"))
      .filter((file) => textOf(file).includes("@/effect/runtime"));

    expect(offenders).toEqual([]);
  });

  it("keeps the Effect runtime out of React components", () => {
    const offenders = [
      ...sourceFiles("src/app"),
      ...sourceFiles("src/components"),
      ...sourceFiles("src/features"),
    ]
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) => textOf(file).includes("@/effect/runtime"));

    expect(offenders).toEqual([]);
  });

  it("wraps every route handler except the auth handler", () => {
    const offenders = sourceFiles("src/app")
      .filter((file) => file.endsWith("/route.ts"))
      .filter((file) => file !== AUTH_HANDLER)
      .filter((file) => !textOf(file).includes("routeHandler("));

    expect(offenders).toEqual([]);
  });
});
