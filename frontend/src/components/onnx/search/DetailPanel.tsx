import type { Detail } from "./detail";
import { button, codeBlock, panel } from "./styles";

/** The pin snippet or the file list of one entry. */
export const DetailPanel = ({ detail, onClose }: { detail: Detail | null; onClose: () => void }) => {
  if (!detail) return null;
  return (
    <div className={panel}>
      <div className="flex gap-2 items-center">
        <b className="mr-auto break-all">{detail.name}</b>
        <button className={button} onClick={() => navigator.clipboard?.writeText(detail.text)}>
          Copy
        </button>
        <button className={button} onClick={onClose}>
          Close
        </button>
      </div>
      <pre className={`${codeBlock} max-h-96`}>{detail.text}</pre>
    </div>
  );
};
