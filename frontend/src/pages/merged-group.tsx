import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { MergedList } from "../components/MergedList";
import { Badge, buttonClass, Card, kit, Page, Section } from "../components/kit";
import { MODEL_GROUPS, type ModelGroupId } from "../data/models";
import { useOnnxEngines, type OnnxShape } from "../functions/onnxEngines";
import { cn } from "../lib/utils";

/** The ONNX run pages of a group (the same ones the menu lists under it). */
const ONNX_PAGES: Partial<Record<ModelGroupId, { shape: OnnxShape; title: string; text: string }[]>> = {
  "speech-to-text": [
    { shape: "transcribe", title: "Transcribe (ONNX)", text: "Speech to text from an audio file." },
    { shape: "analyze", title: "Analyze audio (ONNX)", text: "Finds speech, speakers or sounds in a clip." },
    { shape: "punctuate", title: "Punctuate (ONNX)", text: "Adds punctuation to text that has none." },
  ],
  "audio-conversion": [{ shape: "process", title: "Enhance and separate (ONNX)", text: "Removes noise or splits a mix into parts." }],
};

const OnnxPages = ({ group }: { group: ModelGroupId }) => {
  const engines = useOnnxEngines();
  const pages = ONNX_PAGES[group];
  if (!pages) return null;
  return (
    <Section title="ONNX tools" description="Run on the CPU, with no Python.">
      {pages.map((p) => {
        const count = engines?.filter((e) => e.shape === p.shape && e.installed).length;
        return (
          <Card key={p.shape} stripe={count ? "success" : "neutral"} className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className={cn("text-base font-semibold", kit.ink)}>{p.title}</h3>
                {count !== undefined && (
                  <Badge tone={count ? "success" : "warning"}>
                    {count ? `${count} ${count === 1 ? "model" : "models"} installed` : "No model installed"}
                  </Badge>
                )}
              </div>
              <p className={kit.prose}>{p.text}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {count === 0 && (
                <Link className={buttonClass("secondary")} to="/extensions/onnx-search">
                  Find a model
                </Link>
              )}
              <Link className={buttonClass(count === 0 ? "secondary" : "primary")} to={`/onnx-${p.shape}`}>
                Open
              </Link>
            </div>
          </Card>
        );
      })}
    </Section>
  );
};

/**
 * The page of one group (/text-to-speech, /speech-to-text, /audio-music-generation,
 * /audio-conversion, /conversational-ai): the merged list of the models
 * of the original UI and the engines of the catalog together, the ones ready to use first,
 * the group's ONNX tools, and the rest under "Not installed".
 */
const MergedGroupPage = ({ group }: { group: ModelGroupId }) => {
  const title = MODEL_GROUPS.find((g) => g.id === group)?.title ?? group;
  return (
    <Template title={title}>
      <Page
        title={title}
        actions={
          <Link className={buttonClass("secondary")} to="/extensions/catalog">
            Discover more
          </Link>
        }
      >
        <MergedList group={group} headings={false}>
          <OnnxPages group={group} />
        </MergedList>
      </Page>
    </Template>
  );
};

export default MergedGroupPage;
