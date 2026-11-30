"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formFieldSourceLabel,
  type ClaimFormView,
  type ClaimState,
} from "@/features/claims";

import {
  regenerateClaimFormAction,
  saveClaimFormInputsAction,
} from "./actions";

function statusLabel(status: ClaimFormView["status"]): string {
  switch (status) {
    case "NONE":
      return "Not started";
    case "PENDING":
      return "Pending";
    case "NEEDS_INPUT":
      return "Needs input";
    case "FILLED":
      return "Filled";
    case "FAILED":
      return "Failed";
  }
}

function statusVariant(
  status: ClaimFormView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "FILLED") {
    return "secondary";
  }

  if (status === "FAILED") {
    return "destructive";
  }

  return "outline";
}

function emptyMessage(state: ClaimState): string {
  if (state === "NEEDS_HUMAN") {
    return "The claim needs human review before the claim form can be filled.";
  }

  return "The claim form is filled after the coverage pre-check.";
}

export function ClaimFormCard({
  claimId,
  state,
  form,
}: {
  claimId: string;
  state: ClaimState;
  form: ClaimFormView;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(form.status === "NEEDS_INPUT");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      form.fields.map((field) => [field.key, field.value ?? ""]),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"save" | "regenerate" | null>(null);
  const [preview, setPreview] = useState(false);

  const busy = pending !== null;
  const canEdit =
    (form.status === "NEEDS_INPUT" || form.status === "FILLED") &&
    (state === "COVERAGE_CHECKED" || state === "FORM_FILLED");
  const pdfHref =
    form.document === null
      ? null
      : `/api/claims/${claimId}/documents/${form.document.id}/file`;

  async function onSave() {
    setError(null);
    setPending("save");

    try {
      const result = await saveClaimFormInputsAction({ claimId, values });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      setEditing(false);
      router.refresh();
    } catch {
      setError("Could not save the claim form fields.");
    } finally {
      setPending(null);
    }
  }

  async function onRegenerate() {
    setError(null);
    setPending("regenerate");

    try {
      const result = await regenerateClaimFormAction({ claimId });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not regenerate the claim form.");
    } finally {
      setPending(null);
    }
  }

  return (
    <Card data-testid="claim-form-card">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Claim form</CardTitle>
        <Badge
          data-testid="claim-form-status"
          variant={statusVariant(form.status)}
        >
          {statusLabel(form.status)}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Pre-filled from the case record and its citations. The advisor reviews
          and can edit every field before submission. Perito does not submit
          anything.
        </p>

        {form.status === "NONE" ? (
          <p className="text-muted-foreground">{emptyMessage(state)}</p>
        ) : null}

        {form.status === "PENDING" ? (
          <p className="text-muted-foreground">
            Filling the claim form from the case record…
          </p>
        ) : null}

        {form.status === "FAILED" ? (
          <p className="text-destructive">
            The claim form could not be filled:{" "}
            {form.error ?? "Unknown claim form error."}
          </p>
        ) : null}

        {form.missingRequiredKeys.length > 0 && form.status !== "FAILED" ? (
          <div
            data-testid="claim-form-missing"
            className="rounded-md border border-dashed px-3 py-2 text-xs"
          >
            <p className="font-medium">Advisor input required</p>
            <p className="mt-1 text-muted-foreground">
              {form.missingRequiredKeys
                .map(
                  (key) =>
                    form.fields.find((field) => field.key === key)?.label ??
                    key,
                )
                .join(", ")}
            </p>
          </div>
        ) : null}

        {form.fields.length > 0 ? (
          <div data-testid="claim-form-fields" className="border-t pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Fields</h3>
              <span className="text-xs text-muted-foreground">
                {form.fields.length} fields
                {form.templateVersion !== null
                  ? ` · ${form.templateVersion}`
                  : ""}
              </span>
            </div>

            <ul className="mt-2 divide-y">
              {form.fields.map((field) => (
                <li
                  key={field.key}
                  data-testid={`claim-form-field-${field.key}`}
                  className="space-y-1 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {field.label}
                      {field.required ? "" : " (optional)"}
                    </span>
                    <span
                      data-testid={`claim-form-source-${field.key}`}
                      className="text-xs"
                    >
                      <Badge variant="outline">
                        {formFieldSourceLabel(field.source)}
                      </Badge>
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap break-words">
                    {field.value ?? (
                      <span className="text-muted-foreground">
                        Advisor input required
                      </span>
                    )}
                  </p>

                  {field.citation !== null ? (
                    <Link
                      href={`/claims/${claimId}/documents/${field.citation.documentId}?page=${field.citation.pageNumber}`}
                      className="text-xs underline underline-offset-2 hover:text-muted-foreground"
                      title={field.citation.quote}
                    >
                      {field.citation.documentFilename} · p
                      {field.citation.pageNumber}
                    </Link>
                  ) : null}

                  {field.confidence !== null ? (
                    <p className="text-xs text-muted-foreground">
                      Confidence: {field.confidence}
                    </p>
                  ) : null}

                  {field.updatedBy !== null ? (
                    <p className="text-xs text-muted-foreground">
                      Edited by {field.updatedBy}
                    </p>
                  ) : null}

                  {editing ? (
                    <div className="space-y-1 pt-1">
                      <Label
                        htmlFor={`claim-form-input-${field.key}`}
                        className="text-xs"
                      >
                        {field.label}
                      </Label>
                      <Input
                        id={`claim-form-input-${field.key}`}
                        data-testid={`claim-form-input-${field.key}`}
                        value={values[field.key] ?? ""}
                        disabled={busy}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>

            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
              {canEdit && !editing ? (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="claim-form-edit"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  Edit fields
                </Button>
              ) : null}
              {editing ? (
                <>
                  <Button
                    type="button"
                    data-testid="claim-form-save"
                    disabled={busy}
                    onClick={onSave}
                  >
                    {pending === "save"
                      ? "Saving…"
                      : "Save and regenerate"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setEditing(false);
                      setValues(
                        Object.fromEntries(
                          form.fields.map((field) => [
                            field.key,
                            field.value ?? "",
                          ]),
                        ),
                      );
                    }}
                  >
                    Cancel
                  </Button>
                </>
              ) : null}
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="claim-form-regenerate"
                  disabled={busy}
                  onClick={onRegenerate}
                >
                  {pending === "regenerate" ? "Queueing…" : "Regenerate"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {form.document !== null && pdfHref !== null ? (
          <div className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <a
                data-testid="claim-form-open"
                href={pdfHref}
                target="_blank"
                rel="noreferrer"
                className="text-sm underline underline-offset-2 hover:text-muted-foreground"
              >
                Open PDF
              </a>
              <a
                data-testid="claim-form-download"
                href={`${pdfHref}?download=1`}
                className="text-sm underline underline-offset-2 hover:text-muted-foreground"
              >
                Download
              </a>
              <span className="text-xs text-muted-foreground">
                {form.document.filename}
              </span>
            </div>

            <details onToggle={(event) => setPreview(event.currentTarget.open)}>
              <summary className="cursor-pointer text-xs text-muted-foreground">
                Preview
              </summary>
              {preview ? (
                <iframe
                  title="Claim form PDF"
                  src={pdfHref}
                  className="mt-2 h-[420px] w-full rounded-md border"
                />
              ) : null}
            </details>
          </div>
        ) : null}

        {form.readyForSubmission ? (
          <p className="text-xs text-muted-foreground">
            Every required field is present. Use the submission card below.
          </p>
        ) : null}

        {error !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
