import { readFileSync } from "node:fs";

import ts from "typescript";

export function parseSource(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
}

export function lineOf(sourceFile: ts.SourceFile, node: ts.Node): number {
  return (
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  );
}

export function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const modifiers = ts.canHaveModifiers(node)
    ? ts.getModifiers(node)
    : undefined;

  return modifiers?.some((modifier) => modifier.kind === kind) ?? false;
}

export function isFunctionLike(
  node: ts.Node,
): node is ts.SignatureDeclaration {
  return ts.isFunctionLike(node);
}

export function isEffectCall(
  node: ts.Node,
  name: string,
): node is ts.CallExpression {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === "Effect" &&
    node.expression.name.text === name
  );
}
