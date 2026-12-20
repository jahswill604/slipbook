import { createSupabaseServerClient } from "@/lib/supabase/server";

export type TemplateSample = {
  id: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string | null;
};

/**
 * The vendor's live samples, newest first. Row Level Security limits the rows to
 * vendors the caller belongs to; the vendor_id filter just picks one. Throws on
 * failure so a database error never looks like "no samples yet".
 */
export async function listUploadedSamples(vendorId: string): Promise<TemplateSample[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("receipt_template_samples")
    .select("id, mime_type, size_bytes, uploaded_at")
    .eq("vendor_id", vendorId)
    .eq("status", "uploaded")
    .order("uploaded_at", { ascending: false })
    .limit(20);

  if (error) throw new Error("Could not load your receipt samples.");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    uploadedAt: row.uploaded_at ? String(row.uploaded_at) : null,
  }));
}
