import { Download, X } from "lucide-react";
import { useEffect } from "react";

export type ImageLightboxItem = {
  src: string;
  alt: string;
  title?: string;
  downloadUrl?: string;
};

export function ImageLightbox({
  image,
  onClose,
}: {
  image: ImageLightboxItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!image) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div className="image-lightbox" role="presentation" onClick={onClose}>
      <div className="image-lightbox__panel" role="dialog" aria-modal="true" aria-label={image.title || image.alt} onClick={(event) => event.stopPropagation()}>
        <header className="image-lightbox__head">
          <div>
            <strong>{image.title || image.alt}</strong>
            <span>{image.alt}</span>
          </div>
          <div className="image-lightbox__actions">
            {image.downloadUrl ? (
              <a href={image.downloadUrl} download>
                <Download size={16} />
                下载
              </a>
            ) : null}
            <button type="button" aria-label="关闭图片预览" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="image-lightbox__canvas">
          <img src={image.src} alt={image.alt} />
        </div>
      </div>
    </div>
  );
}
