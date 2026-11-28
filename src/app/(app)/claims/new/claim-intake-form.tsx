"use client";

import {
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { loadDemoPacketAction } from "../actions";

const MAX_FILES = 4;

const sizeFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});

type Problem = {
  detail?: string;
  errors?: Record<string, string[]>;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${sizeFormat.format(bytes / 1024)} KB`;
  }

  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
}

function appendFiles(current: File[], incoming: File[]): File[] {
  const next = [...current];

  for (const file of incoming) {
    const duplicate = next.some(
      (existing) =>
        existing.name === file.name &&
        existing.size === file.size &&
        existing.lastModified === file.lastModified,
    );

    if (!duplicate) {
      next.push(file);
    }
  }

  return next.slice(0, MAX_FILES);
}

export function ClaimIntakeForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [demoPending, setDemoPending] = useState(false);

  const busy = pending || demoPending;

  function addFiles(incoming: FileList | File[]) {
    const selected = Array.from(incoming);
    setFiles((current) => appendFiles(current, selected));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();

    if (!busy) {
      addFiles(event.dataTransfer.files);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (files.length === 0) {
      setError("Add at least one file.");
      return;
    }

    setPending(true);

    try {
      const formData = new FormData();
      formData.set("emailSubject", emailSubject);
      formData.set("emailBody", emailBody);
      formData.set("policyNumber", policyNumber);

      for (const file of files) {
        formData.append("files", file);
      }

      const response = await fetch("/api/claims", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as
        | ({ id?: string } & Problem)
        | null;

      if (!response.ok) {
        setError(
          payload?.errors?.files?.[0] ??
            payload?.errors?.emailSubject?.[0] ??
            payload?.errors?.policyNumber?.[0] ??
            payload?.detail ??
            "Could not create the claim.",
        );
        return;
      }

      if (!payload?.id) {
        setError("Could not create the claim.");
        return;
      }

      router.push(`/claims/${payload.id}`);
    } catch {
      setError("Could not create the claim.");
    } finally {
      setPending(false);
    }
  }

  async function onLoadDemo() {
    setError(null);
    setDemoPending(true);

    try {
      const result = await loadDemoPacketAction();

      if (!result.ok) {
        setError(
          result.error.fields?.files?.[0] ?? result.error.message,
        );
        return;
      }

      router.push(`/claims/${result.data.id}`);
    } catch {
      setError("Could not load the demo packet.");
    } finally {
      setDemoPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Claim packet</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="emailSubject">Email subject</Label>
            <Input
              id="emailSubject"
              name="emailSubject"
              value={emailSubject}
              onChange={(event) => setEmailSubject(event.target.value)}
              placeholder="Colisão na Avenida da Liberdade"
              disabled={busy}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="emailBody">Email body</Label>
            <Textarea
              id="emailBody"
              name="emailBody"
              value={emailBody}
              onChange={(event) => setEmailBody(event.target.value)}
              placeholder="Paste the client email here."
              disabled={busy}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="policyNumber">Policy number</Label>
            <Input
              id="policyNumber"
              name="policyNumber"
              value={policyNumber}
              onChange={(event) => setPolicyNumber(event.target.value)}
              placeholder="AP-2024-88421"
              disabled={busy}
            />
          </div>

          <div className="space-y-2">
            <Label>Files</Label>
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!busy) {
                  inputRef.current?.click();
                }
              }}
              onKeyDown={(event) => {
                if (!busy && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
              className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center transition-colors hover:bg-muted/50"
            >
              <p className="text-sm font-medium">
                Drag files here or click to choose
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, PNG or JPEG. Up to {MAX_FILES} files.
              </p>
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(event) => {
                if (event.target.files) {
                  addFiles(event.target.files);
                }

                event.target.value = "";
              }}
            />
          </div>

          {files.length > 0 ? (
            <ul className="space-y-2">
              {files.map((file) => (
                <li
                  key={`${file.name}-${file.size}-${file.lastModified}`}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(file.size)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={busy}
                    onClick={() =>
                      setFiles((current) =>
                        current.filter((candidate) => candidate !== file),
                      )
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {pending ? "Creating…" : "Create claim"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onLoadDemo}
            >
              {demoPending ? "Loading…" : "Load demo packet"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
