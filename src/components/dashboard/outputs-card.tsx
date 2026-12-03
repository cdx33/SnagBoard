import { Button } from "@/components/ui/button";

const EXPORTS = ["Markdown report", "Jira CSV", "JSON export", "AI brief"] as const;

/** Outputs (SPEC §8/§9). The buttons are wired in B07; until then they are shown but disabled. */
export function OutputsCard({ isTeam }: { isTeam: boolean }) {
  return (
    <section aria-label="Outputs" className="flex flex-col gap-3 rounded-xl border bg-white p-5">
      <div className="flex items-baseline gap-2">
        <h2 className="font-medium">Outputs</h2>
        <span className="text-muted-foreground text-xs">Coming in B07</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {EXPORTS.map((label) => (
          <Button key={label} variant="outline" disabled title="Coming in B07">
            {label}
          </Button>
        ))}
        <Button variant="outline" disabled title="Coming in B07">
          Paste Claude suggestions
        </Button>
        {isTeam ? (
          <Button variant="outline" disabled title="Coming in B07">
            Paste Jira keys
          </Button>
        ) : null}
      </div>
    </section>
  );
}
