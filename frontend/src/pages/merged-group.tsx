import React from "react";
import { Template } from "../components/Template";
import { MergedList } from "../components/MergedList";
import { MODEL_GROUPS, type ModelGroupId } from "../data/models";

/**
 * The page of one group (/text-to-speech, /speech-to-text, /audio-music-generation,
 * /audio-conversion, /conversational-ai): the same list as `/merged#<group>`, the models
 * of the original UI and the engines of the catalog together, installed ones first and
 * the rest behind "More…".
 */
const MergedGroupPage = ({ group }: { group: ModelGroupId }) => {
  const title = MODEL_GROUPS.find((g) => g.id === group)?.title ?? group;
  return (
    <Template title={title}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{title}</h1>
        <MergedList group={group} headings={false} />
      </div>
    </Template>
  );
};

export default MergedGroupPage;
