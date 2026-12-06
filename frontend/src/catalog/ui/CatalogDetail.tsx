import React from "react";
import { Download, ExternalLink, Github } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { isBuiltin } from "../model";
import type { Extension } from "../types";
import { categoryLabel } from "./types";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/**
 * The entry opened: what it is, who made it, its package and requirements, its links and a button that takes it to
 * "Add from JSON" (the same steps as before: check, add to extensions.external.json, install). It installs nothing itself.
 */
export function CatalogDetail({
  entry,
  onClose,
  onInstall,
}: {
  entry: Extension | null;
  onClose: () => void;
  /** Hands the entry on to Add from JSON. */
  onInstall: (entry: Extension) => void;
}) {
  return (
    <Dialog open={!!entry} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" data-testid="catalog-detail">
        {entry && (
          <>
            <DialogHeader className="gap-2">
              <DialogTitle className="text-2xl">{entry.name}</DialogTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{categoryLabel(entry.extension_class)}</Badge>
                {entry.extension_type && <Badge variant="outline">{entry.extension_type}</Badge>}
                {entry.recommended && <Badge variant="outline">Recommended</Badge>}
                {entry.proxy === "native" && <Badge variant="outline">Own environment</Badge>}
                {entry.installed && (
                  <Badge variant="outline" className="border-green-600 text-green-700 dark:text-green-400">
                    Installed{entry.version ? ` ${entry.version}` : ""}
                  </Badge>
                )}
              </div>
              <DialogDescription className="text-base leading-relaxed">{entry.description}</DialogDescription>
            </DialogHeader>

            <dl className="grid gap-4 sm:grid-cols-2">
              {entry.author && <Field label="Original author">{entry.author}</Field>}
              {entry.extension_author && <Field label="Extension author">{entry.extension_author}</Field>}
              {entry.license && <Field label="License">{entry.license}</Field>}
              {entry.extension_platform_version && <Field label="Platform version">{entry.extension_platform_version}</Field>}
              <div className="sm:col-span-2">
                <Field label="Package">
                  <code className="rounded bg-muted px-1.5 py-0.5">{entry.package_name}</code>
                </Field>
              </div>
              {entry.requirements && (
                <div className="sm:col-span-2">
                  <Field label="Requirements">
                    <code className="block break-all rounded bg-muted px-1.5 py-0.5">{entry.requirements}</code>
                  </Field>
                </div>
              )}
            </dl>

            <div className="flex flex-wrap gap-2 pt-2">
              {isBuiltin(entry) ? (
                <Button disabled>Built in, cannot be installed</Button>
              ) : (
                <Button onClick={() => onInstall(entry)} data-testid="catalog-install">
                  <Download className="mr-2 h-4 w-4" />
                  {entry.installed ? "Reinstall or update…" : "Install…"}
                </Button>
              )}
              {entry.extension_website && (
                <Button variant="outline" asChild>
                  <a href={entry.extension_website} target="_blank" rel="noreferrer">
                    <Github className="mr-2 h-4 w-4" />
                    Extension repository
                    <ExternalLink className="ml-2 h-3 w-3" />
                  </a>
                </Button>
              )}
              {entry.website && entry.website !== entry.extension_website && (
                <Button variant="outline" asChild>
                  <a href={entry.website} target="_blank" rel="noreferrer">
                    Original project
                    <ExternalLink className="ml-2 h-3 w-3" />
                  </a>
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
