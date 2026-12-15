"use client";

import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";

/** Logo upload + optional remove, shared by Paramètres société and the company modal. */
export function CompanyLogoField({
  hasLogo,
  logoVersion,
}: {
  hasLogo: boolean;
  logoVersion: string;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const shown =
    !remove && (preview || (hasLogo ? `/api/organization/logo?v=${encodeURIComponent(logoVersion)}` : null));

  return (
    <Field
      label="Logo de la société"
      name="logo"
      hint="PNG, JPEG ou WebP — 1 Mo max. Affiché sur les bulletins et la fiche."
      className="sm:col-span-2"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-muted/40">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- dynamic blob / API logo URL
            <img src={shown} alt="Logo de la société" className="size-full object-contain p-1.5" />
          ) : (
            <ImagePlus className="size-6 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            id="logo"
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="cursor-pointer py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setRemove(false);
              setPreview((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return file ? URL.createObjectURL(file) : null;
              });
            }}
          />
          {hasLogo || preview ? (
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                name="removeLogo"
                value="1"
                checked={remove}
                onChange={(e) => {
                  setRemove(e.target.checked);
                  if (e.target.checked) {
                    setPreview((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                    const input = document.getElementById("logo") as HTMLInputElement | null;
                    if (input) input.value = "";
                  }
                }}
                className="size-4 rounded border-border text-primary focus:ring-primary"
              />
              Supprimer le logo actuel
            </label>
          ) : null}
        </div>
      </div>
    </Field>
  );
}
