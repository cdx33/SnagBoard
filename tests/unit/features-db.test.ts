import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newProjectSlug } from "@shared/slug";
import type { Annotations } from "@shared/package-schema";
import { getDb } from "@/server/db";
import { categories, featureCatalogue, projectFeatures, projects, screens, type Project } from "@/server/db/schema";
import { projectRevision } from "@/server/revision";
import { addState, createFeature, listCatalogue } from "@/server/services/catalogue";
import { listStepScreens, loadDesignContexts, loadSharedNotes } from "@/server/services/steps";
import {
  attachToScreen,
  detachOccurrence,
  detectFeatures,
  listProjectFeatures,
  refreshDesignData,
  setFeatureState,
  setFeatureStatus,
  updateProjectFeature,
} from "@/server/services/features";
import { createIssue, listIssues, updateIssue } from "@/server/services/issues";

/** B11 features against the real (dev) database; annotations are served by a mock. Throw-away rows, deleted afterwards. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

const TAG = `vt${Date.now().toString(36)}`;
const annotationsByUrl = new Map<string, Annotations>();
vi.mock("@/server/annotations", () => ({
  fetchManyAnnotations: async (urls: readonly (string | null)[]) => urls.map((u) => (u ? (annotationsByUrl.get(u) ?? null) : null)),
  fetchAnnotations: async (u: string) => annotationsByUrl.get(u) ?? null,
}));

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });

describe.skipIf(!hasDb)("features (database)", () => {
  let project: Project;
  let widget: string;
  let gizmo: string;
  let flow: string;
  const A = "930-1";
  const B = "930-2";

  const reload = async () => {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    project = p!;
    return project;
  };
  const row = async (featureId: string) => {
    const [r] = await getDb().select().from(projectFeatures).where(eq(projectFeatures.featureId, featureId));
    return r;
  };

  beforeAll(async () => {
    const db = getDb();
    await listCatalogue(); // seeds on first use
    widget = (await createFeature({ name: `${TAG} Widget`, kind: "feature", vendor: null, matchRules: [`${TAG} widget`], statesToCheck: ["Empty", "Full"], notes: null, active: true })).id;
    gizmo = (await createFeature({ name: `${TAG} Gizmo`, kind: "integration", vendor: "Acme", matchRules: [`${TAG} gizmo`], statesToCheck: [], notes: null, active: true })).id;
    flow = (await createFeature({ name: `${TAG} Flow`, kind: "flow", vendor: null, matchRules: [`${TAG} flow`], statesToCheck: [], notes: null, active: true })).id;

    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest features (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b11_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios", "android"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    const url = (key: string) => `https://example.invalid/${TAG}/${key}.json`;
    annotationsByUrl.set(url(A), {
      screenKey: A,
      frame: { width: 430, height: 932 },
      texts: [],
      colors: [],
      fonts: [],
      layers: [],
      components: [
        { nodeId: "1", name: "Cell", componentName: `${TAG} Widget`, variant: "State=Full", box: box(0, 100, 430, 200) },
        { nodeId: "2", name: `${TAG} gizmo button`, componentName: null, box: box(20, 400, 200, 48) },
      ],
    });
    annotationsByUrl.set(url(B), { screenKey: B, frame: { width: 430, height: 932 }, texts: [], colors: [], fonts: [], layers: [] });
    await db.insert(screens).values(
      [A, B].map((key, position) => ({
        projectId: project.id,
        categoryId: c!.id,
        key,
        figmaNodeId: key.replace("-", ":"),
        figmaName: key === B ? `CHECKOUT - ${TAG.toUpperCase()} FLOW` : `Screen ${key}`,
        displayName: `Screen ${key}`,
        position,
        frameW: 430,
        frameH: 932,
        imageUrl: "https://example.invalid/a.webp",
        imageW: 860,
        imageH: 1864,
        imageScale: 2,
        thumbUrl: "https://example.invalid/t.webp",
        thumbW: 240,
        thumbH: 520,
        annotationsUrl: url(key),
      })),
    );
  }, 30_000);

  afterAll(async () => {
    const db = getDb();
    if (project) await db.delete(projects).where(eq(projects.id, project.id));
    const ids = [widget, gizmo, flow].filter(Boolean);
    if (ids.length) await db.delete(featureCatalogue).where(inArray(featureCatalogue.id, ids));
  }, 30_000);

  it("detects features from component, instance and frame names and stores the summary", async () => {
    const summary = await detectFeatures(project);
    expect(summary).toMatchObject({ screensWithComponents: 1, totalScreens: 2 });
    const data = await listProjectFeatures(await reload());
    const mine = data.features.filter((f) => f.name.startsWith(TAG)).map((f) => f.name).sort();
    expect(mine).toEqual([`${TAG} Flow`, `${TAG} Gizmo`, `${TAG} Widget`]);
    const occ = data.occurrences.filter((o) => [widget, gizmo, flow].includes(o.featureId));
    expect(occ.find((o) => o.featureId === widget)).toMatchObject({ screenKey: A, box: box(0, 100, 430, 200), source: "auto" });
    expect(occ.find((o) => o.featureId === flow)).toMatchObject({ screenKey: B, box: null });
    expect(project.featureDetection).toMatchObject({ screens: 2, screensWithComponents: 1 });
  });

  it("re-detect keeps statuses, ticks and manual occurrences", async () => {
    await setFeatureStatus(project, widget, "ios", "works", "Anna");
    await setFeatureState(project, widget, "ios", "Full", true, "Anna");
    await setFeatureState(project, widget, "android", "Empty", true, "Ben");
    const manual = await attachToScreen(project, gizmo, B, "Anna");
    await detectFeatures(project);
    const r = await row(widget);
    expect(r?.platformState.ios).toMatchObject({ status: "works", by: "Anna", states: { Full: { by: "Anna" } } });
    expect(r?.platformState.android?.states?.Empty?.by).toBe("Ben");
    const data = await listProjectFeatures(project);
    expect(data.occurrences.some((o) => o.id === manual.id && o.source === "manual")).toBe(true);
    await setFeatureState(project, widget, "ios", "Full", false, "Anna");
    expect((await row(widget))?.platformState.ios?.states).toEqual({});
    await expect(setFeatureState(project, widget, "ios", "Nope", true, "Anna")).rejects.toMatchObject({ code: "unprocessable" });
    await detachOccurrence(project, manual.id);
    const auto = data.occurrences.find((o) => o.featureId === gizmo && o.source === "auto")!;
    await expect(detachOccurrence(project, auto.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("an open linked issue sets Has issues from Works / Not checked, never over Out of scope, and it stays after fixing", async () => {
    await setFeatureStatus(project, gizmo, "android", "out_of_scope", "Anna");
    const issue = await createIssue(
      project,
      { screenKey: A, target: "design", shape: "pin", x: 0.1, y: 0.5, elementName: "Gizmo", body: "Wrong colour", severity: "P2", platform: "ios", featureId: widget },
      "Tester",
    );
    expect(issue.featureId).toBe(widget);
    expect((await row(widget))?.platformState.ios?.status).toBe("has_issues");
    expect((await row(widget))?.platformState.android?.status).toBeUndefined(); // not on Android

    // Linking a feature by edit; "Also on Android" spreads Has issues there, but not over Out of scope.
    let updated = await updateIssue(project, issue.number, { version: issue.version, featureId: gizmo }, "Tester");
    expect((await row(gizmo))?.platformState.ios?.status).toBe("has_issues");
    updated = await updateIssue(project, issue.number, { version: updated.version, alsoOn: "android" }, "Tester");
    expect((await row(gizmo))?.platformState.android?.status).toBe("out_of_scope");

    // Resolve → stays Has issues; Works anyway → a later plain edit doesn't flip it back.
    updated = await updateIssue(project, issue.number, { version: updated.version, status: "resolved" }, "Tester");
    expect((await row(gizmo))?.platformState.ios?.status).toBe("has_issues");
    await setFeatureStatus(project, gizmo, "ios", "works", "Anna");
    updated = await updateIssue(project, issue.number, { version: updated.version, status: "open", platform: "ios" }, "Tester");
    expect((await row(gizmo))?.platformState.ios?.status).toBe("has_issues");
    await setFeatureStatus(project, gizmo, "ios", "works", "Anna");
    await updateIssue(project, issue.number, { version: updated.version, body: "Still the wrong colour" }, "Tester");
    expect((await row(gizmo))?.platformState.ios?.status).toBe("works");

    const gizmoKey = (await listProjectFeatures(project)).features.find((f) => f.id === gizmo)!.key;
    expect((await listIssues(project, { feature: [gizmoKey] })).map((i) => i.number)).toEqual([issue.number]);
    expect(await listIssues(project, { feature: ["none"] })).toEqual([]);
  });

  it("notes and assignee are versioned; feature changes move the revision", async () => {
    const before = await projectRevision(project);
    const r = await row(widget);
    const saved = await updateProjectFeature(project, widget, { version: r!.version, notes: " Check the empty cart ", assignee: "Ben" });
    expect(saved).toMatchObject({ notes: "Check the empty cart", assignee: "Ben", version: r!.version + 1 });
    await expect(updateProjectFeature(project, widget, { version: r!.version, notes: "x" })).rejects.toMatchObject({ code: "conflict" });
    expect(await projectRevision(project)).not.toBe(before);
  });

  it("rejects an inactive feature on an issue", async () => {
    await getDb().update(featureCatalogue).set({ active: false }).where(eq(featureCatalogue.id, flow));
    await expect(
      createIssue(
        project,
        { screenKey: B, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Title", body: "Wrong colour", severity: "P2", platform: "ios", featureId: flow },
        "Tester",
      ),
    ).rejects.toMatchObject({ code: "unprocessable" });
  });

  it("Refresh design data stores design notes; a feature found only in a note gets a whole-screen row via the note (B15)", async () => {
    const ctx = {
      section: null,
      heading: "Test",
      items: [
        { source: "label" as const, text: "Reached", nodeId: "9:1" },
        { source: "note" as const, text: `Uses the ${TAG} gizmo for payment`, nodeId: "9:2", nodeName: "Note" },
      ],
    };
    const res = await refreshDesignData(project, [{ key: B, annotationsUrl: `https://example.invalid/${TAG}/${B}.json`, designContext: ctx }]);
    expect(res.updated).toBe(1);
    const [stored] = await getDb().select({ ctx: screens.designContext }).from(screens).where(and(eq(screens.projectId, project.id), eq(screens.key, B)));
    expect(stored!.ctx).toEqual(ctx);

    const data = await listProjectFeatures(await reload());
    const viaNote = data.occurrences.find((o) => o.featureId === gizmo && o.screenKey === B);
    expect(viaNote).toMatchObject({ box: null, source: "auto", via: "note", matchedName: `Uses the ${TAG} gizmo for payment` });
    // Screen A matches gizmo by a layer name: no note row there.
    expect(data.occurrences.find((o) => o.featureId === gizmo && o.screenKey === A)?.via).toBeNull();

    const listed = await listStepScreens(project.id);
    expect(listed.find((s) => s.key === B)?.notes).toBe(2);
    expect(listed.find((s) => s.key === A)?.notes).toBe(0);
    expect([...(await loadDesignContexts(project.id)).keys()]).toEqual([B]);

    await refreshDesignData(project, [{ key: B, annotationsUrl: `https://example.invalid/${TAG}/${B}.json` }]);
    expect((await listStepScreens(project.id)).find((s) => s.key === B)?.notes).toBe(0);
  });

  it("a component description on 2 screens is shared: not counted per screen, listed once (B15)", async () => {
    const desc = { source: "component" as const, text: `${TAG} grid cell description`, nodeId: "9:5", nodeName: "Grid cell" };
    const cat = { source: "category_note" as const, text: "Editable via Support", nodeId: "9:6", nodeName: "Note" };
    await refreshDesignData(project, [
      { key: A, annotationsUrl: `https://example.invalid/${TAG}/${A}.json`, designContext: { section: null, heading: "Test", items: [cat, desc] } },
      { key: B, annotationsUrl: `https://example.invalid/${TAG}/${B}.json`, designContext: { section: null, heading: "Test", items: [desc] } },
    ]);
    const listed = await listStepScreens(project.id);
    expect(listed.find((s) => s.key === A)?.notes).toBe(1); // the category note; the shared description isn't counted
    expect(listed.find((s) => s.key === B)?.notes).toBe(0);
    expect(await loadSharedNotes(project.id)).toEqual([{ id: "S1", componentName: "Grid cell", text: desc.text, nodeId: "9:5", screenKeys: [A, B] }]);

    // Only on one screen again: it is that screen's own note.
    await refreshDesignData(project, [{ key: B, annotationsUrl: `https://example.invalid/${TAG}/${B}.json` }]);
    expect((await listStepScreens(project.id)).find((s) => s.key === A)?.notes).toBe(2);
    expect(await loadSharedNotes(project.id)).toEqual([]);
  });

  it("From the design: addState appends once, case-insensitive", async () => {
    const f = await addState(widget, "Reached");
    expect(f.statesToCheck).toEqual(["Empty", "Full", "Reached"]);
    expect((await addState(widget, "reached")).statesToCheck).toEqual(["Empty", "Full", "Reached"]);
  });
});
