"use client";

import { useRef, useState } from "react";
import { ImageIcon, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  uploadStoredFile,
  UploadRequestError,
  getUploadUsage,
} from "@/features/uploads/api/client";
import { ImageCropDialog } from "@/features/uploads/components/image-crop-dialog";
import { useUpdateOrganization } from "@/features/organization/api/use-organization";
import {
  MAX_ORG_BANNER_BYTES,
  MAX_ORG_LOGO_BYTES,
} from "@/lib/uploads";
import { cn } from "@/lib/utils";

const ACCEPT = "image/jpeg,image/png,image/webp,image/jpg";

export function OrgBrandingImageField({
  orgSlug,
  orgId,
  kind,
  imageUrl,
}: {
  orgSlug: string;
  orgId: string;
  kind: "org_logo" | "org_banner";
  imageUrl: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const updateOrg = useUpdateOrganization(orgSlug);
  const [uploading, setUploading] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const isBanner = kind === "org_banner";
  const maxBytes = isBanner ? MAX_ORG_BANNER_BYTES : MAX_ORG_LOGO_BYTES;
  const label = isBanner ? "Company banner" : "Company logo";
  const hint = isBanner
    ? "JPEG, PNG or WebP up to 5 MB. 1600 × 400 works best."
    : "JPEG, PNG or WebP up to 2 MB. 400 × 400 works best.";

  function closeCropper() {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFileSelected(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose a JPEG, PNG, or WebP image");
      return;
    }
    if (file.size > maxBytes) {
      toast.error(
        isBanner ? "Banner must be under 5MB" : "Logo must be under 2MB",
      );
      return;
    }

    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(URL.createObjectURL(file));
  }

  async function uploadCroppedFile(file: File) {
    const usage = await getUploadUsage().catch(() => null);
    if (usage && usage.configured === false) {
      toast.error("File storage is not configured.");
      return;
    }

    setUploading(true);
    try {
      const result = await uploadStoredFile({
        kind,
        file,
        orgId,
      });
      if (result.publicUrl) {
        await queryClient.invalidateQueries({ queryKey: ["organizations"] });
        await queryClient.invalidateQueries({ queryKey: ["jobs"] });
        toast.success(`${isBanner ? "Banner" : "Logo"} uploaded`);
      }
      closeCropper();
    } catch (error) {
      toast.error(
        error instanceof UploadRequestError || error instanceof Error
          ? error.message
          : "Failed to upload image",
      );
    } finally {
      setUploading(false);
    }
  }

  async function clearImage() {
    try {
      await updateOrg.mutateAsync(
        isBanner ? { bannerUrl: null } : { logoUrl: null },
      );
      toast.success(`${isBanner ? "Banner" : "Logo"} removed`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to remove image",
      );
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold text-text-primary">{label}</h3>
        <p className="text-[13px] text-text-secondary">{hint}</p>
      </div>
      <div
        className={cn(
          "relative overflow-hidden rounded-[var(--radius-lg)] bg-surface-sunken",
          isBanner ? "aspect-[4/1]" : "aspect-square w-24",
        )}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <ImageIcon className="size-5 text-text-muted" aria-hidden />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || updateOrg.isPending}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {imageUrl ? "Replace" : "Upload"}
        </Button>
        {imageUrl ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={uploading || updateOrg.isPending}
            onClick={() => void clearImage()}
          >
            <X className="h-4 w-4" />
            Remove
          </Button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        aria-label={`Upload ${label}`}
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />
      <ImageCropDialog
        open={Boolean(cropSrc)}
        imageSrc={cropSrc}
        title={isBanner ? "Crop banner" : "Crop logo"}
        aspect={isBanner ? 4 / 1 : 1}
        outputMaxWidth={isBanner ? 1600 : 400}
        outputMaxHeight={isBanner ? 400 : 400}
        confirmLabel={uploading ? "Uploading…" : "Save crop"}
        onCancel={closeCropper}
        onConfirm={uploadCroppedFile}
      />
    </section>
  );
}
