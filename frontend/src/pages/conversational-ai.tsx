import { ModelGroup } from "../components/ModelGroup";
import { Template } from "../components/Template";

export const ConversationalAIModelList = () => <ModelGroup id="conversational-ai" />;

export default function ConversationalAI() {
  return (
    <Template title="Conversational AI">
      <div className="w-full max-w-6xl p-2">
        <ConversationalAIModelList />
      </div>
    </Template>
  );
}
