import {
  ArrowUpRight,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Mic,
  Star,
  Trash2,
} from "lucide-react";
import React from "react";
import { Link } from "react-router-dom";

import { Badge } from "../../components/ui/badge";
import { Button, ButtonProps } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { cn } from "../../lib/utils";
import { errorText } from "../../functions/goData";
import {
  deleteGeneration,
  openGenerationFolder,
  saveGenerationTo,
  saveGenerationToVoices,
} from "../../functions/historyActions";
import { sendToBarkAsVoice } from "../../tabs/BarkGenerationParams";
import { GenerationRaw } from "../../types/Generation";
import { ClipPlayer } from "./ClipPlayer";
import { chipsOf, dateOf, detailsOf, modelOf, sourceOf, titleOf } from "./generationView";

/** A text longer than this is cut to a few lines until "Show more" is pressed. */
const LONG_TEXT = 220;

const IconButton = React.forwardRef<HTMLButtonElement, ButtonProps & { label: string }>(({ label, className, children, ...props }, ref) => (
  <Button
    ref={ref}
    type="button"
    variant="ghost"
    size="icon"
    title={label}
    aria-label={label}
    className={cn("h-8 w-8 text-muted-foreground hover:text-foreground", className)}
    {...props}
  >
    {children}
  </Button>
));
IconButton.displayName = "IconButton";

const timeOf = (g: GenerationRaw) => {
  const d = dateOf(g);
  return d ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
};

/**
 * One generation of the History: the text, the player, the few settings worth
 * seeing at a glance, the actions, and every other setting behind "Details".
 *
 * The actions go through the Go server (functions/historyActions). A copy
 * never replaces anything, so saving the same generation twice says so; one
 * line under the card says what happened. Delete asks first.
 */
export const GenerationCard = ({
  generation,
  collection,
  collections,
  onDeleted,
  showDate = true,
  showImage = true,
  className,
}: {
  generation: GenerationRaw;
  collection: string;
  collections: string[];
  onDeleted: (filename: string) => void;
  /** Off where a day heading above the cards already says the day. */
  showDate?: boolean;
  /** Off in the gallery, where the picked image is already on screen. */
  showImage?: boolean;
  className?: string;
}) => {
  const folder = generation.folder_root;
  const title = titleOf(generation);
  const model = modelOf(generation);
  const source = sourceOf(generation);
  const chips = chipsOf(generation);
  const details = detailsOf(generation);
  const isFavorites = collection === "favorites";
  const targets = collections.filter((c) => c !== collection && c !== "favorites");
  const npz = generation.api_filename?.replace(".ogg", ".npz");

  const [expanded, setExpanded] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const [starred, setStarred] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [imageOk, setImageOk] = React.useState(true);

  const run = async (busy: string, work: () => Promise<unknown>, done: string) => {
    setMessage(busy);
    setFailed(false);
    try {
      await work();
      setMessage(done);
      return true;
    } catch (e) {
      setFailed(true);
      setMessage(errorText(e));
      return false;
    }
  };
  const saveTo = async (to: string) => {
    if (!folder) return false;
    return run("Saving…", () => saveGenerationTo(folder, to), `Saved to ${to}`);
  };
  const favorite = async () => {
    if (await saveTo("favorites")) setStarred(true);
  };
  const remove = async () => {
    if (!folder) return;
    if (await run("Deleting…", () => deleteGeneration(folder), "Deleted")) onDeleted(generation.filename);
  };
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(title);
      setFailed(false);
      setMessage("Copied the text");
    } catch {
      setFailed(true);
      setMessage("The browser did not allow copying.");
    }
  };

  const long = title.length > LONG_TEXT;
  const time = showDate ? `${dateOf(generation)?.toLocaleDateString(undefined, { month: "short", day: "numeric" }) ?? ""} ${timeOf(generation)}` : timeOf(generation);

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-shadow hover:shadow-md",
        className
      )}
    >
      <header className="flex items-center gap-2">
        {source ? (
          // The page the generation was made on (or the engine's page): open it to make another.
          <Link
            to={source.href}
            title={`Open ${source.label}`}
            className="max-w-[60%] rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Badge variant="secondary" className="gap-1 truncate font-medium capitalize hover:bg-accent hover:text-accent-foreground">
              <span className="truncate">{model.replace(/_/g, " ")}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
              <span className="sr-only">Open {source.label}</span>
            </Badge>
          </Link>
        ) : (
          <Badge variant="secondary" className="max-w-[60%] truncate font-medium capitalize">
            {model.replace(/_/g, " ")}
          </Badge>
        )}
        {(isFavorites || starred) && (
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Favorite" />
        )}
        <time className="ml-auto shrink-0 text-xs text-muted-foreground" dateTime={generation.date}>
          {time.trim()}
        </time>
      </header>

      {showImage && generation.image && imageOk && (
        <img
          src={"/" + generation.image}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImageOk(false)}
          className="h-20 w-full rounded-lg bg-muted object-cover"
        />
      )}

      <div className="min-w-0">
        <p
          className={cn(
            "whitespace-pre-line wrap-break-word text-[15px] leading-relaxed",
            long && !expanded && "line-clamp-4"
          )}
        >
          {title}
        </p>
        {long && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="mt-1 text-xs font-medium text-primary hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>

      <ClipPlayer src={"/" + generation.filename} />

      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <li
              key={c.label}
              title={c.label}
              className="max-w-full truncate rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            >
              <span className="opacity-70">{c.label} </span>
              <span className="font-medium text-foreground">{c.value}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="-mx-1 flex items-center gap-0.5 border-t pt-2">
        {!isFavorites && folder && (
          <IconButton
            label={starred ? "Saved to favorites" : "Add to favorites"}
            onClick={favorite}
            className={cn(starred && "text-amber-500 hover:text-amber-500")}
          >
            <Star className={cn("h-4 w-4", starred && "fill-current")} />
          </IconButton>
        )}
        <IconButton label="Copy the text" onClick={copyText}>
          <Copy className="h-4 w-4" />
        </IconButton>
        <IconButton label="Download" asChild>
          <a href={"/" + generation.filename} download>
            <Download className="h-4 w-4" />
          </a>
        </IconButton>
        {folder && (
          <IconButton label="Open the folder" onClick={() => run("Opening…", () => openGenerationFolder(folder), "Opened the folder")}>
            <FolderOpen className="h-4 w-4" />
          </IconButton>
        )}

        {folder && (targets.length > 0 || (model === "bark" && npz)) && (
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <IconButton label="More">
                <MoreHorizontal className="h-4 w-4" />
              </IconButton>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-56 p-1 text-sm">
              {model === "bark" && npz && (
                <>
                  <MenuItem
                    icon={<FolderPlus className="h-4 w-4" />}
                    onClick={() => {
                      setMenuOpen(false);
                      run("Saving…", () => saveGenerationToVoices(npz), "Saved to voices");
                    }}
                  >
                    Save to voices
                  </MenuItem>
                  <MenuItem
                    icon={<Mic className="h-4 w-4" />}
                    onClick={() => {
                      setMenuOpen(false);
                      sendToBarkAsVoice(npz);
                    }}
                  >
                    Use as voice
                  </MenuItem>
                </>
              )}
              {targets.length > 0 && (
                <>
                  <div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Save a copy to</div>
                  {targets.map((c) => (
                    <MenuItem
                      key={c}
                      icon={<FolderPlus className="h-4 w-4" />}
                      onClick={() => {
                        setMenuOpen(false);
                        saveTo(c);
                      }}
                    >
                      {c}
                    </MenuItem>
                  ))}
                </>
              )}
            </PopoverContent>
          </Popover>
        )}

        {folder && (
          <Popover open={confirmOpen} onOpenChange={setConfirmOpen}>
            <PopoverTrigger asChild>
              <IconButton label="Delete" className="ml-auto hover:text-destructive">
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 text-sm">
              <p>Delete this generation from the disk? This cannot be undone.</p>
              <div className="mt-3 flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setConfirmOpen(false);
                    remove();
                  }}
                >
                  Delete
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>

      {message && (
        <p role="status" className={cn("-mt-1 text-xs", failed ? "text-destructive" : "text-muted-foreground")}>
          {message}
        </p>
      )}

      {details.length > 0 && (
        <details className="group -mt-1 text-xs">
          <summary className="flex cursor-pointer select-none list-none items-center gap-1 text-muted-foreground hover:text-foreground">
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            Details ({details.length})
          </summary>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
            {details.map((d) => (
              <React.Fragment key={d.key}>
                <dt className="capitalize text-muted-foreground">{d.key}</dt>
                <dd className="break-all text-foreground">{d.value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
};

const MenuItem = ({
  icon,
  children,
  onClick,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
  >
    <span className="text-muted-foreground">{icon}</span>
    <span className="min-w-0 truncate">{children}</span>
  </button>
);
