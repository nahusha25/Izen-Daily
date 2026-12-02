import { useRef } from "react";
import { LoaderCircle, Paperclip, Upload, X } from "lucide-react";
import { request } from "./api";

const allowed = ".png,.jpg,.jpeg,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt";

export function AttachmentLink({ url, name, preview = false }) {
  if (!url) return null;
  let link, basename;
  try {
    link = new URL(url, window.location.origin);
    if (!["https:", "http:"].includes(link.protocol)) return null;
    basename = decodeURIComponent(link.pathname.split("/").pop()).replace(/^[0-9a-f]{12}_/, "");
  } catch {
    return null;
  }
  const label = name || basename || "Attachment";
  return (
    <a className="attachment-link" href={link.href} target="_blank" rel="noopener noreferrer">
      {preview && /\.(png|jpe?g|webp)$/i.test(link.pathname) ? (
        <img src={link.href} alt="" loading="lazy" />
      ) : (
        <Paperclip size={15} />
      )}
      {label}
    </a>
  );
}

export function AttachmentInput({
  attachment,
  setAttachment,
  locked,
  uploading,
  onUploading,
  onError,
}) {
  const input = useRef(null);
  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (
      !file.size ||
      file.size > 10 * 1024 * 1024 ||
      !allowed.split(",").some((ext) => file.name.toLowerCase().endsWith(ext))
    ) {
      onError("Choose a supported, non-empty file up to 10 MB.");
      return;
    }
    onUploading(true);
    onError("");
    try {
      const body = new FormData();
      body.append("file", file);
      setAttachment(await request("upload_attachment", body));
    } catch (e) {
      onError(e.message);
    } finally {
      onUploading(false);
    }
  }
  return (
    <div>
      <h3>Attachment</h3>
      <div className="attachment-controls">
        <AttachmentLink url={attachment?.file_url} name={attachment?.file_name} />
        {!locked && (
          <>
            <input ref={input} type="file" hidden accept={allowed} onChange={upload} />
            <button
              type="button"
              className="secondary"
              disabled={uploading}
              onClick={() => input.current.click()}
            >
              {uploading ? (
                <LoaderCircle className="animate-spin" size={16} />
              ) : (
                <Upload size={16} />
              )}
              {uploading ? "Uploading…" : "Upload file"}
            </button>
            {attachment && (
              <button
                type="button"
                disabled={uploading}
                className="icon-button"
                aria-label="Remove attachment"
                onClick={() => setAttachment(null)}
              >
                <X size={16} />
              </button>
            )}
          </>
        )}
        {locked && !attachment && <small>No attachment</small>}
      </div>
    </div>
  );
}
