import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders, joinUrl } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOLDER_NAMES: Record<string, string> = {
  profile: "profile_images",
  signature: "employee_signatures",
  employee_file: "201_emp_files",
  hr_attachment: "hr_attachments",
};

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

/**
 * POST /api/employees/upload?type=profile
 * POST /api/employees/upload?type=signature
 *
 * Accepts multipart FormData with a `file` field.
 * Proxies to the active entity's Directus /files endpoint, placing the file
 * into the configured Directus folder (profile_images / employee_signatures).
 */
export async function POST(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config?.apiBase) {
      return NextResponse.json(
        { error: "No enterprise entity selected. Please visit the portal to choose one." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(req.url);
    const type = (searchParams.get("type") || "").trim();
    const targetFolderName = FOLDER_NAMES[type];

    const authHeaders = buildForwardHeaders(req, config);
    // Remove Content-Type if present so fetch sets multipart boundary automatically
    const uploadHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(authHeaders)) {
      if (k.toLowerCase() !== "content-type") {
        uploadHeaders[k] = v;
      }
    }

    let folderId: string | undefined;
    if (targetFolderName) {
      try {
        const folderRes = await fetch(
          joinUrl(
            config.apiBase,
            `/folders?filter[name][_eq]=${encodeURIComponent(targetFolderName)}`
          ),
          {
            method: "GET",
            headers: uploadHeaders,
            cache: "no-store",
          }
        );
        if (folderRes.ok) {
          const folderJson = await folderRes.json().catch(() => null);
          if (Array.isArray(folderJson?.data) && folderJson.data.length > 0) {
            folderId = String(folderJson.data[0].id);
          }
        }
      } catch (err) {
        console.warn(`[employees/upload] Could not resolve folder "${targetFolderName}":`, err);
      }
    }

    const incomingForm = await req.formData();
    const file = incomingForm.get("file");
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "File too large (Max 10MB)" }, { status: 413 });
    }

    // IMPORTANT: metadata fields (folder) MUST come BEFORE the file binary
    // Directus processes multipart fields sequentially.
    const outgoingForm = new FormData();
    if (folderId) {
      outgoingForm.append("folder", folderId);
    }
    const fileName =
      "name" in file && typeof (file as File).name === "string" && (file as File).name
        ? (file as File).name
        : type === "signature"
          ? "signature.png"
          : "profile.jpg";
    outgoingForm.append("file", file, fileName);

    const uploadRes = await fetch(joinUrl(config.apiBase, "/files"), {
      method: "POST",
      headers: uploadHeaders,
      body: outgoingForm,
    });

    const result = await uploadRes.json().catch(() => null);
    if (!uploadRes.ok) {
      const msg =
        result?.errors?.[0]?.message ||
        result?.error ||
        `Directus file upload failed (${uploadRes.status})`;
      return NextResponse.json({ error: msg, details: result }, { status: uploadRes.status });
    }

    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error("POST /api/employees/upload error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
