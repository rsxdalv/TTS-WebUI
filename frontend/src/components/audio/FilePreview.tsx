import React from "react";
import { AudioPlayer } from "../AudioComponents";

/** The player for a file picked in the browser and not uploaded. */
export const FilePreview = ({ file }: { file: File | null }) => {
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return file && url ? <AudioPlayer url={url} showDownload={false} /> : null;
};
