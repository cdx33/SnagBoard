import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { getDb } from "@/server/db";
import { buildShots, categories, events, projects, screens, type Project } from "@/server/db/schema";
import { getIssueTimeline } from "@/server/issue-timeline";
import { getJourney, loadJourneyInput } from "@/server/journey";
import { applyChanges } from "@/server/services/changes";
import { unmappedCount } from "@/server/services/features";
import { acceptIssue, confirmSeverities, createIssue, updateIssue } from "@/server/services/issues";
import { markJourney } from "@/server/services/journey";
import { addSuggestions, planSuggestions } from "@/server/services/suggestions";
import { finishFirstPass } from "@/server/services/rounds";

/** B13 journey + severity confirmed on a real database (DATABASE_URL); throw-away project. Skipped without it. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("project journey and severity confirmed (database, SPEC §8.4)", () => {
  let project: Project;
  const KEYS = ["940-1", "940-2"];
  const ids: Record<string, string> = {};
  const pin = (severity: "P1" | "P2" | "P3" = "P2", key = KEYS[0]!): CreateIssueBody => ({
    screenKey: key,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName: "Price",
    body: "Wrong colour",
    severity,
    platform: "ios",
  });
  const reload = async () => {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    project = p!;
    return project;
  };

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest journey (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b13_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    for (const [i, key] of KEYS.entries()) {
      const [s] = await db
        .insert(screens)
        .values({
          projectId: project.id,
          categoryId: c!.id,
          key,
          figmaNodeId: key.replace("-", ":"),
          figmaName: `Screen ${i}`,
          displayName: `Screen ${i}`,
          position: i,
          frameW: 430,
          frameH: 932,
          imageUrl: "https://example.invalid/a.webp",
          imageW: 860,
          imageH: 1864,
          imageScale: 2,
          thumbUrl: "https://example.invalid/t.webp",
          thumbW: 240,
          thumbH: 520,
        })
        .returning();
      ids[key] = s!.id;
    }
  }, 30_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("starts at Screenshots with every screen missing one", async () => {
    const input = await loadJourneyInput(project, { isTeam: true });
    expect(input.screens).toBe(2);
    expect(input.platforms).toMatchObject([{ platform: "ios", required: 2, requiredDone: 0, firstMissing: KEYS[0], reviewed: 0 }]);
    const { journey, next } = await getJourney(project, { isTeam: true });
    expect(journey.current).toBe("screenshots");
    expect(next.id).toBe("screenshots");
    expect(next.sentence).toBe("2 screens still need a screenshot.");

    await getDb()
      .insert(buildShots)
      .values(KEYS.map((k) => ({ screenId: ids[k]!, round: 1, url: "https://example.invalid/b.png", width: 430, height: 932 })));
    expect((await getJourney(project, { isTeam: true })).journey.current).toBe("review");
  }, 30_000);

  it("confirms severity: people yes, Claude no — until a person confirms", async () => {
    const human = await createIssue(project, pin("P1"), "Anna");
    expect(human.severityConfirmed).toBe(true);

    const paste = {
      format: "snag-suggestions@1",
      project: project.slug,
      suggestions: [{ screenKey: KEYS[1], target: "design", shape: "pin", x: 0.2, y: 0.2, elementName: "Title", body: "Looks off here", severity: "P1" }],
    };
    const [suggested] = await addSuggestions(project, await planSuggestions(project, paste), "Claude run");
    const accepted = await acceptIssue(project, suggested!.number, suggested!.version, "Anna");
    expect(accepted.severityConfirmed).toBe(false);

    const confirmed = await updateIssue(project, accepted.number, { version: accepted.version, severityConfirmed: true }, "Anna");
    expect(confirmed.severityConfirmed).toBe(true);
    const edited = await getDb()
      .select()
      .from(events)
      .where(and(eq(events.projectId, project.id), eq(events.type, "issue_edited")));
    expect(edited.some((e) => (e.data as { to?: { severityConfirmed?: boolean } }).to?.severityConfirmed === true)).toBe(true);

    // Claude changes the severity → unconfirmed again; a person picking one confirms it.
    await applyChanges(
      project,
      { format: "snag-changes@1", project: project.slug, note: "Triage", changes: [{ issue: accepted.number, set: { severity: "P2" } }] },
      { by: "Anna", team: true, selected: null },
    );
    const afterClaude = await updateIssue(project, accepted.number, { version: confirmed.version + 1, assignee: "Dev" }, "Anna");
    expect(afterClaude.severityConfirmed).toBe(false);
    expect((await loadJourneyInput(project, { isTeam: true })).issues.unconfirmedP1P2).toBe(1);

    expect(await confirmSeverities(project, [accepted.number, human.number], "Ben")).toEqual([accepted.number]);
    expect((await loadJourneyInput(project, { isTeam: true })).issues.unconfirmedP1P2).toBe(0);
  }, 60_000);

  it("Mark handed off covers the round's open issues, with Undo, and is logged", async () => {
    await finishFirstPass(project, "Team");
    await reload();
    let { journey, next } = await getJourney(project, { isTeam: true });
    expect(journey.current).toBe("triage");
    expect(next.id).toBe("hand-off");

    const marks = await markJourney(project, "handed_off", false, "Anna");
    expect(marks.handedOff?.["1"]?.by).toBe("Anna");
    ({ journey, next } = await getJourney(await reload(), { isTeam: true }));
    expect(journey.stages.find((s) => s.id === "triage")?.status).toBe("done");
    expect(journey.current).toBe("fixing");
    expect(next.id).toBe("fixing");

    const undone = await markJourney(await reload(), "handed_off", true, "Anna");
    expect(undone.handedOff?.["1"]).toBeUndefined();
    const logged = await getDb()
      .select()
      .from(events)
      .where(and(eq(events.projectId, project.id), eq(events.type, "journey_marked")));
    expect(logged.map((e) => e.data)).toEqual(
      expect.arrayContaining([expect.objectContaining({ mark: "handed_off", round: 1 }), expect.objectContaining({ mark: "handed_off", undo: true })]),
    );
  }, 60_000);

  it("Skip features is stored on the project and undoable", async () => {
    expect((await markJourney(await reload(), "features_skipped", false, "Anna")).featuresSkipped?.by).toBe("Anna");
    const { journey } = await getJourney(await reload(), { isTeam: true });
    expect(journey.stages.find((s) => s.id === "features")?.status).toBe("skipped");
    expect((await markJourney(await reload(), "features_skipped", true, "Anna")).featuresSkipped).toBeUndefined();
    await expect(markJourney(project, "features_done", false, null)).rejects.toMatchObject({ code: "unprocessable" });
  }, 30_000);

  it("builds the issue timeline from events", async () => {
    const issue = await createIssue(project, pin("P2", KEYS[1]), "Anna");
    await updateIssue(project, issue.number, { version: issue.version, status: "resolved", platform: "ios" }, "Dev");
    const steps = await getIssueTimeline(await reload(), issue.number);
    expect(steps.map((s) => s.kind)).toEqual(["logged", "fixed"]);
    expect(steps[0]).toMatchObject({ by: "Anna", round: 1 });
  }, 30_000);

  it("counts only visible unmapped components", () => {
    const u = (name: string, small = false) => ({ name, norm: name, uses: 1, screenKeys: [], sample: { screenKey: "x", box: { x: 0, y: 0, w: 1, h: 1 } }, small });
    expect(unmappedCount([u("Banner"), u("_icon", true), u("Card")])).toBe(2);
  });
});
