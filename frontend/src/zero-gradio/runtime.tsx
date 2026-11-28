// The small hand-written runtime the generated tabs import: the call protocol and three widgets.
import React from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Progress = { fraction: number | null; desc: string | null };

/** POST /gradio_api/call/{api}, then read the SSE stream; resolves with the output list. */
export async function callApi(
  base: string,
  api: string,
  data: unknown[],
  on: { progress?: (p: Progress) => void; info?: (m: string) => void } = {}
) {
  const post = await fetch(`${base}/gradio_api/call/${api}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!post.ok) throw new Error(`${api}: ${post.status}`);
  const { event_id } = await post.json();
  const res = await fetch(`${base}/gradio_api/call/${api}/${event_id}`);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`${api}: stream ended`);
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.*)$/m.exec(block)?.[1];
      const payload = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? "null");
      if (ev === "complete") return payload as any[];
      if (ev === "error") throw new Error(String(payload));
      if (ev === "progress") on.progress?.(payload);
      if (ev === "info") on.info?.(payload.message);
    }
  }
}

export { fileUrl } from "./files";

export function Field({ label, info, children }: { label?: string; info?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {label ? <Label>{label}</Label> : null}
      {children}
      {info ? <p className="text-xs text-muted-foreground">{info}</p> : null}
    </div>
  );
}

/** Select over [label, value] pairs whose values may be booleans or numbers. */
export function Choice({
  options,
  value,
  onChange,
}: {
  options: [string, any][];
  value: any;
  onChange: (v: any) => void;
}) {
  const idx = options.findIndex(([, v]) => v === value);
  return (
    <Select value={idx >= 0 ? String(idx) : undefined} onValueChange={(i) => onChange(options[Number(i)][1])}>
      <SelectTrigger>
        <SelectValue placeholder={String(value ?? "")} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map(([l], i) => (
          <SelectItem key={i} value={String(i)}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
