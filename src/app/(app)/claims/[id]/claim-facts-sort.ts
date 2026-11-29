import type { ClaimFactView } from "@/features/claims";

export type ClaimFactsSortKey =
  | "field"
  | "value"
  | "confidence"
  | "evidence";

export type ClaimFactsSortDirection = "asc" | "desc";

export type ClaimFactsSort = {
  key: ClaimFactsSortKey;
  direction: ClaimFactsSortDirection;
} | null;

export function sortClaimFacts(
  facts: ClaimFactView[],
  sort: ClaimFactsSort,
): ClaimFactView[] {
  if (sort === null) {
    return [...facts];
  }

  const direction = sort.direction === "asc" ? 1 : -1;
  const originalIndex = new Map(
    facts.map((fact, index) => [fact.field, index]),
  );
  const collator = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  });
  const originalOrder = (left: ClaimFactView, right: ClaimFactView): number =>
    (originalIndex.get(left.field) ?? 0) -
    (originalIndex.get(right.field) ?? 0);

  const compare = (
    left: ClaimFactView,
    right: ClaimFactView,
  ): number => {
    if (sort.key === "field") {
      return (
        collator.compare(left.label, right.label) ||
        originalOrder(left, right)
      );
    }

    if (sort.key === "value") {
      const leftMissing = left.value === null;
      const rightMissing = right.value === null;

      if (leftMissing !== rightMissing) {
        return leftMissing ? 1 : -1;
      }

      if (left.value === null || right.value === null) {
        return originalOrder(left, right);
      }

      return (
        collator.compare(left.value, right.value) * direction ||
        originalOrder(left, right)
      );
    }

    if (sort.key === "confidence") {
      const leftMissing = left.value === null && !left.required;
      const rightMissing = right.value === null && !right.required;

      if (leftMissing !== rightMissing) {
        return leftMissing ? 1 : -1;
      }

      if (leftMissing && rightMissing) {
        return originalOrder(left, right);
      }

      return (
        (left.confidence - right.confidence) * direction ||
        originalOrder(left, right)
      );
    }

    const leftCitation = left.citation;
    const rightCitation = right.citation;

    if ((leftCitation === null) !== (rightCitation === null)) {
      return leftCitation === null ? 1 : -1;
    }

    if (leftCitation === null || rightCitation === null) {
      return originalOrder(left, right);
    }

    return (
      (collator.compare(
        leftCitation.documentFilename,
        rightCitation.documentFilename,
      ) ||
        leftCitation.pageNumber - rightCitation.pageNumber) * direction ||
      originalOrder(left, right)
    );
  };

  return [...facts].sort(compare);
}
