// getFindings and preview (docs/SPEC.md section 4.2), as plain functions and as query
// definitions. The model's registry cannot import the rules, so the two definitions are
// listed here.
import { apply, type AnyQueryDefinition, type Command, type Id, type ProjectDocument, type QueryDefinition } from "@diagramble/model";
import { z } from "zod";
import { runRules } from "./engine.ts";
import type { Finding } from "./finding.ts";
import { builtInProfile, type Profile } from "./profile.ts";
import { rules } from "./registry.ts";

export function getFindings(doc: ProjectDocument, profile: Profile = builtInProfile): Finding[] {
  return runRules(rules, doc, profile);
}

export type PreviewResult =
  | { ok: true; doc: ProjectDocument; findings: Finding[] }
  | { ok: false; index: number; code: "invalid" | "idInUse" | "refused"; message: string; ids?: Id[] };

/** Applies the commands in order to a copy; stops at the first one the model refuses. */
export function preview(doc: ProjectDocument, commands: Command[]): PreviewResult {
  let current = doc;
  for (const [index, command] of commands.entries()) {
    const result = apply(current, command, "student");
    if (!result.ok) {
      return { ok: false, index, code: result.code, message: result.message, ...(result.ids ? { ids: result.ids } : {}) };
    }
    current = result.doc;
  }
  return { ok: true, doc: current, findings: getFindings(current) };
}

const GetFindingsArgs = z.strictObject({});
type GetFindingsArgs = z.infer<typeof GetFindingsArgs>;

const getFindingsQuery: QueryDefinition<GetFindingsArgs, Finding[]> = {
  name: "getFindings",
  kind: "query",
  sentence: "List the problems the rules find in the project.",
  args: GetFindingsArgs,
  run: (doc) => getFindings(doc),
};

const PreviewArgs = z.strictObject({
  commands: z.array(z.strictObject({
    type: z.string().meta({ description: "The command's name." }),
    args: z.unknown().optional().meta({ description: "The command's arguments." }),
  })).meta({ description: "The commands to try, in order." }),
});
type PreviewArgs = z.infer<typeof PreviewArgs>;

const previewQuery: QueryDefinition<PreviewArgs, PreviewResult> = {
  name: "preview",
  kind: "query",
  sentence: "Show the project and its problems as they would be after a list of commands, without applying them.",
  args: PreviewArgs,
  run: (doc, args) => preview(doc, args.commands),
};

export const findingQueries: AnyQueryDefinition[] = [getFindingsQuery, previewQuery];
