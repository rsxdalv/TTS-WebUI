// Unit 12 (page shell) owns this file.
import { Template } from "../../components/Template";
import { DawPage } from "../../daw/DawPage";

/** The /tools/daw page (lazy route in routes.tsx): a lightweight multitrack editor. */
export default function ToolsDaw() {
  return (
    <Template title="DAW">
      <DawPage />
    </Template>
  );
}
