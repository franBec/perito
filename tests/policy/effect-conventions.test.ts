import ts from "typescript";
import { describe, expect, it } from "vitest";

import {
  hasModifier,
  isEffectCall,
  isFunctionLike,
  lineOf,
  parseSource,
} from "./ast";
import { sourceFiles } from "./files";

const APPLICATION_FILE = /^src\/features\/[^/]+\/application\/.+\.ts$/;

function returnedEffectGen(body: ts.ConciseBody): ts.Node[] {
  if (!ts.isBlock(body)) {
    return isEffectCall(body, "gen") ? [body] : [];
  }

  const hits: ts.Node[] = [];

  const visit = (node: ts.Node) => {
    if (isFunctionLike(node)) {
      return;
    }

    if (
      ts.isReturnStatement(node) &&
      node.expression !== undefined &&
      isEffectCall(node.expression, "gen")
    ) {
      hits.push(node);
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(body, visit);

  return hits;
}

function exportedUseCaseOffenders(path: string): string[] {
  const sourceFile = parseSource(path);
  const offenders: string[] = [];

  const record = (body: ts.ConciseBody | undefined) => {
    if (body === undefined) {
      return;
    }

    for (const node of returnedEffectGen(body)) {
      offenders.push(`${path}:${lineOf(sourceFile, node)}`);
    }
  };

  for (const statement of sourceFile.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    ) {
      record(statement.body);
      continue;
    }

    if (
      ts.isVariableStatement(statement) &&
      hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    ) {
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;

        if (
          initializer !== undefined &&
          (ts.isArrowFunction(initializer) ||
            ts.isFunctionExpression(initializer))
        ) {
          record(initializer.body);
        }
      }
    }
  }

  return offenders;
}

describe("effect conventions", () => {
  it("names exported use cases with Effect.fn", () => {
    const files = sourceFiles("src/features")
      .filter((file) => APPLICATION_FILE.test(file))
      .filter((file) => !file.endsWith(".test.ts"));

    expect(files.length).toBeGreaterThan(0);

    const offenders = files.flatMap(exportedUseCaseOffenders);

    expect(
      offenders,
      'Exported use cases must use Effect.fn("name")(function* ...) instead of returning Effect.gen.',
    ).toEqual([]);
  });
});
