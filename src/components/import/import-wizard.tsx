"use client";

import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { getJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import {
  applyGlobalChoice,
  defaultChoices,
  resolvePlan,
  type GlobalChoice,
  type ImportChoices,
} from "@/lib/import/plan";
import {
  projectNameSchema,
  type CreateProjectBody,
  type PackageLookup,
} from "@/lib/import/schemas";
import { StepChoose } from "./step-choose";
import { StepPairs } from "./step-pairs";
import { StepPhoneFull } from "./step-phone-full";
import { StepProgress } from "./step-progress";
import { StepFeatures } from "./step-features";
import { StepScreens } from "./step-screens";
import { WizardImagesProvider } from "./wizard-images";
import { StepSummary } from "./step-summary";
import { DEFAULT_PLATFORMS, PLATFORMS, type Platform } from "@shared/constants";
import { disposePackage, type LoadedPackage, type ResumeTarget } from "./types";
import { useImportRun, type ImportJob } from "./use-import-run";

type StepId =
  | "choose"
  | "summary"
  | "phoneFull"
  | "pairs"
  | "screens"
  | "features"
  | "import";

const STEP_LABELS: Record<StepId, string> = {
  choose: "Package",
  summary: "Summary",
  phoneFull: "Phone / full",
  pairs: "Pairs",
  screens: "Screens",
  features: "Features",
  import: "Import",
};

const STEP_TITLES: Record<StepId, string> = {
  choose: "Choose a design package",
  summary: "Check the package",
  phoneFull: "Phone vs full length — step 1 of 2",
  pairs: "Phone vs full length — step 2 of 2",
  screens: "Choose screens",
  features: "Features on these screens",
  import: "Importing",
};

/** Import wizard (SPEC §10). Nothing is uploaded before the final Import click. */
export function ImportWizard({
  initialInbox,
  resume,
  demo = false,
}: {
  initialInbox: string | null;
  resume: ResumeTarget | null;
  demo?: boolean;
}) {
  const router = useRouter();
  const [pkg, setPkg] = useState<LoadedPackage | null>(null);
  const [step, setStep] = useState<StepId>("choose");
  const [name, setName] = useState("");
  const [global, setGlobal] = useState<GlobalChoice>("full");
  const [choices, setChoices] = useState<ImportChoices | null>(null);
  const [lookup, setLookup] = useState<PackageLookup | null>(null);
  const [platforms, setPlatforms] = useState<Platform[]>([
    ...DEFAULT_PLATFORMS,
  ]);
  const lastJob = useRef<ImportJob | null>(null);
  const { state, start, cancel } = useImportRun(pkg);

  // Free the worker and thumbnail URLs when the package changes or the page unmounts.
  useEffect(() => () => (pkg ? disposePackage(pkg) : undefined), [pkg]);

  useEffect(() => {
    if (state.status === "done") router.push(`/p/${state.slug}`);
  }, [state, router]);

  const steps = useMemo<StepId[]>(() => {
    if (resume) return ["choose", "import"];
    const m = pkg?.manifest;
    const hasPairs = (m?.variantGroups.length ?? 0) > 0;
    const hasDupes = (m?.duplicateGroups.length ?? 0) > 0;
    return [
      "choose",
      "summary",
      ...(hasPairs ? (["phoneFull"] as const) : []),
      ...(hasPairs || hasDupes ? (["pairs"] as const) : []),
      "screens",
      "features",
      "import",
    ];
  }, [pkg, resume]);

  const plan = useMemo(
    () => (pkg && choices ? resolvePlan(pkg.manifest, choices) : null),
    [pkg, choices],
  );
  const planKeys = useMemo(() => plan?.screens.map((s) => s.key) ?? [], [plan]);

  const run = useCallback(
    (job: ImportJob) => {
      lastJob.current = job;
      setStep("import");
      void start(job);
    },
    [start],
  );

  // `start` reads the package from the hook's latest render, so run resume jobs after pkg is set.
  const pendingResume = useRef<string | null>(null);
  useEffect(() => {
    if (pkg && pendingResume.current) {
      const projectId = pendingResume.current;
      pendingResume.current = null;
      run({ kind: "resume", projectId });
    }
  }, [pkg, run]);

  const onLoaded = useCallback(
    (loaded: LoadedPackage) => {
      setPkg(loaded);
      if (resume) {
        pendingResume.current = resume.projectId;
        return;
      }
      const m = loaded.manifest;
      setName(
        `${m.source.figmaFileName} — ${m.source.rootNodeName}`.slice(0, 120),
      );
      setGlobal("full");
      setChoices(defaultChoices(m, "full"));
      setLookup(null);
      getJson<PackageLookup>(
        `/api/projects/lookup?packageId=${encodeURIComponent(m.packageId)}`,
      )
        .then(setLookup)
        .catch(() => setLookup(null));
      setStep("summary");
    },
    [resume],
  );

  const index = steps.indexOf(step);
  const go = (delta: 1 | -1) => {
    const next = steps[index + delta];
    if (!next) return;
    if (next === "choose") setPkg(null);
    setStep(next);
  };

  const nameOk = projectNameSchema.safeParse(name).success;
  const categoriesOk = plan
    ? plan.categories.every((c) => c.name.trim().length > 0)
    : false;
  const screenCount = plan?.screens.length ?? 0;

  function startImport() {
    if (!pkg || !plan) return;
    const m = pkg.manifest;
    const body: CreateProjectBody = {
      name: name.trim(),
      packageId: m.packageId,
      packageVersion: m.version,
      source: {
        figmaFileKey: m.source.figmaFileKey,
        figmaFileName: m.source.figmaFileName,
        rootNodeId: m.source.rootNodeId,
        figmaUrl: m.source.figmaUrl,
      },
      device: m.device,
      categories: plan.categories,
      screens: plan.screens,
      platforms: PLATFORMS.filter((p) => platforms.includes(p)),
    };
    run({ kind: "new", body });
  }

  function retry() {
    if (
      state.status === "paused" ||
      (state.status === "failed" && state.projectId)
    ) {
      run({ kind: "resume", projectId: state.projectId! });
    } else if (lastJob.current) {
      run(lastJob.current);
    }
  }

  const importing = step === "import";

  return (
    <div className="flex flex-col gap-6">
      <ol
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
        aria-label="Import steps"
      >
        {steps.map((s, i) => (
          <li
            key={s}
            className="flex items-center gap-2"
            aria-current={s === step ? "step" : undefined}
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs",
                i < index &&
                  "border-primary bg-primary text-primary-foreground",
                i === index && "border-primary text-primary font-semibold",
                i > index && "text-muted-foreground",
              )}
            >
              {i < index ? (
                <CheckIcon className="size-3.5" aria-hidden />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cn(
                i === index ? "font-medium" : "text-muted-foreground",
              )}
            >
              {STEP_LABELS[s]}
            </span>
            {i < steps.length - 1 ? (
              <span className="text-muted-foreground px-1">›</span>
            ) : null}
          </li>
        ))}
      </ol>

      <h1 className="text-xl font-semibold">
        {resume && step === "choose" ? "Resume import" : STEP_TITLES[step]}
      </h1>

      {step === "choose" ? (
        <StepChoose
          initialInbox={initialInbox}
          resume={resume}
          demo={demo}
          onLoaded={onLoaded}
        />
      ) : null}

      {step === "summary" && pkg ? (
        <StepSummary
          manifest={pkg.manifest}
          fileName={pkg.fileName}
          name={name}
          onNameChange={setName}
          platforms={platforms}
          onPlatformsChange={setPlatforms}
          lookup={lookup}
          onResumeExisting={(projectId) => run({ kind: "resume", projectId })}
        />
      ) : null}

      {step === "phoneFull" && pkg && choices ? (
        <WizardImagesProvider pkg={pkg}>
          <StepPhoneFull
            manifest={pkg.manifest}
            thumbs={pkg.thumbs}
            value={global}
            onChange={(g) => {
              setGlobal(g);
              setChoices(applyGlobalChoice(choices, g));
            }}
          />
        </WizardImagesProvider>
      ) : null}

      {step === "pairs" && pkg && choices ? (
        <WizardImagesProvider pkg={pkg}>
          <StepPairs
            manifest={pkg.manifest}
            thumbs={pkg.thumbs}
            choices={choices}
            onChange={setChoices}
          />
        </WizardImagesProvider>
      ) : null}

      {step === "screens" && pkg && choices ? (
        <WizardImagesProvider pkg={pkg}>
          <StepScreens
            manifest={pkg.manifest}
            thumbs={pkg.thumbs}
            choices={choices}
            onChange={setChoices}
          />
        </WizardImagesProvider>
      ) : null}

      {step === "features" && pkg ? (
        <WizardImagesProvider pkg={pkg}>
          <StepFeatures pkg={pkg} screenKeys={planKeys} />
        </WizardImagesProvider>
      ) : null}

      {importing ? (
        <StepProgress state={state} onCancel={cancel} onRetry={retry} />
      ) : null}

      {!importing && step !== "choose" ? (
        <div className="sticky bottom-0 -mx-6 flex items-center gap-3 border-t bg-white/95 px-6 py-3 backdrop-blur">
          <Button variant="outline" onClick={() => go(-1)}>
            Back
          </Button>
          <span className="text-muted-foreground ml-auto text-sm">
            {step === "screens" || step === "features"
              ? `Importing ${plural(screenCount, "screen")}`
              : null}
          </span>
          {step === "features" ? (
            <Button
              onClick={startImport}
              disabled={!nameOk || !categoriesOk || screenCount === 0}
            >
              Import
            </Button>
          ) : (
            <Button
              onClick={() => go(1)}
              disabled={
                (step === "summary" && !nameOk) ||
                (step === "screens" &&
                  (!nameOk || !categoriesOk || screenCount === 0))
              }
            >
              Next
            </Button>
          )}
        </div>
      ) : null}
      {step === "screens" && !categoriesOk ? (
        <p className="text-destructive text-sm">
          Category names can&apos;t be empty.
        </p>
      ) : null}
      {step === "screens" && !nameOk ? (
        <p className="text-destructive text-sm">
          Go back and enter a project name.
        </p>
      ) : null}
    </div>
  );
}
