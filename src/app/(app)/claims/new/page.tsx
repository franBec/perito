import { ClaimIntakeForm } from "./claim-intake-form";

export default function NewClaimPage() {
  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div>
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          New claim
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload the email, policy, photos and invoice. PDF, PNG or JPEG, up to
          four files.
        </p>
      </div>

      <ClaimIntakeForm />
    </div>
  );
}
