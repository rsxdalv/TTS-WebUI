import { useEffect } from "react";

/**
 * Marks the page as one that shows a frame (Gradio, an extension, an external
 * page): the page background is then flat instead of fading to white, see
 * body.has-frame in globals.css. Used by FullscreenFrame and by the pages that
 * embed their own iframe.
 */
export const useFramedPage = () => {
  useEffect(() => {
    document.body.classList.add("has-frame");
    return () => document.body.classList.remove("has-frame");
  }, []);
};
