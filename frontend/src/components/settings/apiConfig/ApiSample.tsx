/** The card with a client example for the chosen preset. */
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";

export const ApiSample = ({ voice }: { voice: string }) => (
  <Card>
    <CardHeader>
      <CardTitle>API Sample Code</CardTitle>
      <CardDescription>Examples for using the API</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="space-y-2">
        <Label>Python (OpenAI Compatible)</Label>
        <div className="bg-gray-100 p-4 rounded-md font-mono text-sm">
          <pre>{`from openai import OpenAI

client = OpenAI(
    api_key="sk-1234567890",
    base_url="http://localhost:7778/v1"
)

with client.audio.speech.with_streaming_response.create(
    model="global_preset",
    voice="${voice || "your_preset_name"}",
    input="Today is a wonderful day to build something people love!",
) as response:
    audio = response.read()
    with open("audio.mp3", "wb") as f:
        f.write(audio)`}</pre>
        </div>
      </div>
    </CardContent>
  </Card>
);
