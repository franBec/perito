import ts from "typescript";
import { describe, expect, it } from "vitest";

import { isEffectCall, lineOf, parseSource } from "./ast";
import { sourceFiles, textOf } from "./files";

const AI_SDK_IMPORT =
  /(?:from\s+|import\()\s*["'](?:ai|@openrouter\/ai-sdk-provider)["']/;

describe("llm adapter boundary", () => {
  it("keeps AI SDK imports inside the OpenRouter adapter", () => {
    const offenders = sourceFiles("src/features/llm")
      .filter(
        (file) => !file.startsWith("src/features/llm/adapters/openrouter/"),
      )
      .filter((file) => AI_SDK_IMPORT.test(textOf(file)));

    expect(offenders).toEqual([]);
  });

  it("keeps the fixture adapter free of the claims feature", () => {
    const fixture = textOf("src/features/llm/adapters/fixture/fixture-llm.ts");

    expect(fixture).not.toContain("@/features/claims");
  });
});

const LLM_ADAPTERS = "src/features/llm/adapters";
const CONFIGURED_TIMEOUT = /Duration\.millis\(\s*config\.timeoutMs\s*\)/;

function liveAdapterFiles(): string[] {
  return sourceFiles(LLM_ADAPTERS)
    .filter((file) => !file.includes("/fixture/"))
    .filter((file) => !file.endsWith(".test.ts"));
}

function callsNamed(
  sourceFile: ts.SourceFile,
  name: string,
): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];

  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) {
      calls.push(node);
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);

  return calls;
}

function callsEffect(
  sourceFile: ts.SourceFile,
  name: string,
): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];

  const visit = (node: ts.Node) => {
    if (isEffectCall(node, name)) {
      calls.push(node);
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);

  return calls;
}

function propertyNamed(
  node: ts.ObjectLiteralExpression,
  name: string,
): ts.ObjectLiteralElementLike | undefined {
  return node.properties.find((property) => {
    if (ts.isSpreadAssignment(property)) {
      return false;
    }

    return ts.isIdentifier(property.name) && property.name.text === name;
  });
}

function isPipedThroughTimeout(call: ts.CallExpression): boolean {
  let current: ts.Node = call;

  while (current.parent !== undefined) {
    const access = current.parent;

    if (
      !ts.isPropertyAccessExpression(access) ||
      access.expression !== current ||
      access.parent === undefined ||
      !ts.isCallExpression(access.parent) ||
      access.parent.expression !== access
    ) {
      return false;
    }

    const pipeCall = access.parent;

    if (
      access.name.text === "pipe" &&
      pipeCall.arguments.some(
        (argument) =>
          isEffectCall(argument, "timeoutOrElse") ||
          isEffectCall(argument, "timeout"),
      )
    ) {
      return true;
    }

    current = pipeCall;
  }

  return false;
}

describe("llm call bounds", () => {
  it("pipes every provider call through a timeout", () => {
    const files = liveAdapterFiles();

    expect(files.length).toBeGreaterThan(0);

    const offenders = files.flatMap((file) => {
      const sourceFile = parseSource(file);

      return callsEffect(sourceFile, "tryPromise")
        .filter((call) => !isPipedThroughTimeout(call))
        .map((call) => `${file}:${lineOf(sourceFile, call)}`);
    });

    expect(
      offenders,
      "Pipe every Effect.tryPromise in a live LLM adapter through Effect.timeoutOrElse.",
    ).toEqual([]);
  });

  it("forwards an abort signal to the provider", () => {
    const offenders = liveAdapterFiles().flatMap((file) => {
      const sourceFile = parseSource(file);

      return callsNamed(sourceFile, "generateText")
        .filter((call) => {
          const options = call.arguments[0];

          return (
            options === undefined ||
            !ts.isObjectLiteralExpression(options) ||
            propertyNamed(options, "abortSignal") === undefined
          );
        })
        .map((call) => `${file}:${lineOf(sourceFile, call)}`);
    });

    expect(
      offenders,
      "Pass abortSignal to generateText so an interrupted fiber cancels the HTTP request.",
    ).toEqual([]);
  });

  it("declares the tryPromise parameter that receives the abort signal", () => {
    const offenders = liveAdapterFiles().flatMap((file) => {
      const sourceFile = parseSource(file);

      return callsEffect(sourceFile, "tryPromise")
        .filter((call) => {
          const options = call.arguments[0];

          if (options === undefined || !ts.isObjectLiteralExpression(options)) {
            return true;
          }

          const tryProperty = propertyNamed(options, "try");

          if (
            tryProperty === undefined ||
            !ts.isPropertyAssignment(tryProperty)
          ) {
            return true;
          }

          const thunk = tryProperty.initializer;

          return (
            !(ts.isArrowFunction(thunk) || ts.isFunctionExpression(thunk)) ||
            thunk.parameters.length === 0
          );
        })
        .map((call) => `${file}:${lineOf(sourceFile, call)}`);
    });

    expect(
      offenders,
      "Effect.tryPromise allocates no AbortController for a zero-argument thunk. Declare the signal parameter.",
    ).toEqual([]);
  });

  it("reads the timeout from configuration", () => {
    const offenders = liveAdapterFiles()
      .filter((file) => textOf(file).includes("Effect.tryPromise("))
      .filter((file) => !CONFIGURED_TIMEOUT.test(textOf(file)));

    expect(
      offenders,
      "Use Duration.millis(config.timeoutMs) so the bound cannot drift to a literal.",
    ).toEqual([]);
  });
});
