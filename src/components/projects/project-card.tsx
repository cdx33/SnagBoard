"use client";

import { ArchiveIcon, ArchiveRestoreIcon, CopyIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { UNDO_TOAST_MS } from "@shared/constants";
import type { ProjectStatus } from "@shared/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DuplicateDialog } from "@/components/projects/duplicate-dialog";
import { requestJson } from "@/lib/api-client";
import { copyMarkerText } from "@/lib/duplicate/schemas";
import { formatDate, plural } from "@/lib/format";
import { PROJECT_NAME_MAX } from "@/lib/import/schemas";

export interface ProjectCardData {
  id: string;
  slug: string;
  name: string;
  status: ProjectStatus;
  version: number;
  createdAt: string;
  screenCount: number;
  openIssueCount: number;
  /** B15.2: set when this project is a duplicate; `copying` while its files are still being copied. */
  copiedFrom?: { name: string; at: string; copying: boolean } | null;
}

export function ProjectCard({ project }: { project: ProjectCardData }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"rename" | "delete" | "duplicate" | null>(null);
  const copying = project.copiedFrom?.copying === true;
  const importing = project.status === "importing" && !copying;

  async function setArchived(archived: boolean, version = project.version, undoable = true) {
    try {
      const res = await requestJson<{ project: { version: number } }>("PATCH", `/api/projects/${project.id}`, { version, archived });
      const message = archived ? `Archived “${project.name}” — it is now read-only` : `Restored “${project.name}”`;
      toast.success(message, {
        duration: UNDO_TOAST_MS,
        action: undoable ? { label: "Undo", onClick: () => void setArchived(!archived, res.project.version, false) } : undefined,
      });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the project.");
      router.refresh();
    }
  }

  return (
    <li className="relative flex flex-col gap-3 rounded-xl border bg-white p-4 hover:border-neutral-300" aria-label={project.name}>
      <div className="flex items-start gap-2">
        <Link
          href={importing ? `/import?resume=${project.id}` : copying ? "#" : `/p/${project.slug}`}
          onClick={copying ? (e) => { e.preventDefault(); setDialog("duplicate"); } : undefined}
          className="min-w-0 flex-1 font-medium after:absolute after:inset-0 hover:underline"
        >
          <span className="line-clamp-2" title={project.name}>
            {project.name}
          </span>
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative z-10 -mt-1 -mr-1" aria-label={`Actions for ${project.name}`}>
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={() => setDialog("rename")}>
              <PencilIcon /> Rename
            </DropdownMenuItem>
            {project.status === "archived" ? (
              <DropdownMenuItem onSelect={() => void setArchived(false)}>
                <ArchiveRestoreIcon /> Restore
              </DropdownMenuItem>
            ) : !importing ? (
              <DropdownMenuItem onSelect={() => void setArchived(true)}>
                <ArchiveIcon /> Archive
              </DropdownMenuItem>
            ) : null}
            {project.status === "ready" || project.status === "archived" ? (
              <DropdownMenuItem onSelect={() => setDialog("duplicate")}>
                <CopyIcon /> Duplicate project…
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
              <Trash2Icon /> Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="text-muted-foreground text-sm">
        {formatDate(project.createdAt)} · {plural(project.screenCount, "screen")} · {plural(project.openIssueCount, "open issue")}
      </p>

      {project.copiedFrom ? (
        <p className="text-muted-foreground -mt-1 text-xs" data-testid="copy-marker">
          {copyMarkerText(project.copiedFrom)}
        </p>
      ) : null}

      {copying ? (
        <div className="relative z-10 flex items-center gap-2">
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
            Copying…
          </Badge>
          <Button size="sm" onClick={() => setDialog("duplicate")}>
            Resume
          </Button>
        </div>
      ) : importing ? (
        <div className="relative z-10 flex items-center gap-2">
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
            Import incomplete
          </Badge>
          <Button size="sm" asChild>
            <Link href={`/import?resume=${project.id}`}>Resume</Link>
          </Button>
        </div>
      ) : project.status === "archived" ? (
        <div>
          <Badge variant="secondary">Archived</Badge>
        </div>
      ) : null}

      <RenameDialog project={project} open={dialog === "rename"} onClose={() => setDialog(null)} />
      <DuplicateDialog
        open={dialog === "duplicate"}
        onClose={() => setDialog(null)}
        source={project}
        resume={copying ? { projectId: project.id, slug: project.slug, name: project.name } : null}
      />
      <DeleteDialog project={project} open={dialog === "delete"} onClose={() => setDialog(null)} />
    </li>
  );
}

function RenameDialog({ project, open, onClose }: { project: ProjectCardData; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await requestJson("PATCH", `/api/projects/${project.id}`, { version: project.version, name });
      toast.success("Project renamed");
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename the project.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
        else setName(project.name);
      }}
    >
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`rename-${project.id}`}>Name</Label>
            <Input id={`rename-${project.id}`} value={name} maxLength={PROJECT_NAME_MAX} onChange={(e) => setName(e.target.value)} autoFocus />
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending || name.trim() === ""}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ project, open, onClose }: { project: ProjectCardData; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const matches = typed.trim() === project.name.trim();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!matches) return;
    setPending(true);
    setError(null);
    try {
      await requestJson("DELETE", `/api/projects/${project.id}`, { confirmName: typed });
      toast.success(`Deleted “${project.name}”`);
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the project.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
        else setTyped("");
      }}
    >
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Delete this project?</DialogTitle>
            <DialogDescription>
              This permanently deletes “{project.name}”: its screens, images, build shots and issues. It can&apos;t be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`delete-${project.id}`}>Type the project name to confirm</Label>
            <Input id={`delete-${project.id}`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={!matches || pending}>
              {pending ? "Deleting…" : "Delete project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
