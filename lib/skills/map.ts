/**
 * The proof map behind the Skills section: which skill is proved by which project or job, read
 * both ways. Built once from the copy in content/site.ts, so nothing here names a skill itself.
 */

/** A project or a job, by the name it is shown under and where its link leads. */
export type ProofLink = { label: string; href: string };

/** Skills as the copy holds them: grouped by what he does with them, each with what proves it. */
export type SkillGroup = { title: string; skills: { name: string; proof: ProofLink[] }[] };

/** What proves skills, with how many of them it proves. */
export type MapProof = ProofLink & { id: string; count: number };

/** A skill, where it stands in the grid, and the ids of what proves it, in the order the copy gives. */
export type MapSkill = { id: string; name: string; group: number; row: number; proofs: string[] };

export type ProofMap = {
  proofs: MapProof[];
  groups: { title: string; skills: MapSkill[] }[];
};

/** What is pointed at: one skill, or one project or job. */
export type Focus = { kind: "skill" | "proof"; id: string };

/** One line of the map: a skill and one thing that proves it. */
export type Wire = { skill: string; proof: string };

/** What a focus lights up. With no focus nothing is lit and nothing is dimmed. */
export type Lit = { skills: ReadonlySet<string>; proofs: ReadonlySet<string>; wires: Wire[] };

/** A name as an id: lower case, words joined by hyphens. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The id of a project or job: the place its link leads to, or its name where the link has none. */
export function proofId(proof: ProofLink): string {
  const place = proof.href.split("#")[1];
  return place ? place : slug(proof.label);
}

/**
 * Builds the map. `order` is the order the projects and the job are listed in. One that proves a
 * skill but is missing from it is added after the rest, so no link is ever dropped.
 */
export function buildMap(groups: SkillGroup[], order: ProofLink[]): ProofMap {
  const proofs = new Map<string, MapProof>(order.map((proof) => [proofId(proof), { ...proof, id: proofId(proof), count: 0 }]));

  const built = groups.map((group, groupIndex) => ({
    title: group.title,
    skills: group.skills.map((skill, row): MapSkill => {
      const ids = skill.proof.map((proof) => {
        const id = proofId(proof);
        const known = proofs.get(id) ?? { ...proof, id, count: 0 };
        proofs.set(id, { ...known, count: known.count + 1 });
        return id;
      });
      return { id: slug(skill.name), name: skill.name, group: groupIndex, row, proofs: ids };
    }),
  }));

  return { proofs: [...proofs.values()], groups: built };
}

/** Every skill of the map, group by group. */
export function allSkills(map: ProofMap): MapSkill[] {
  return map.groups.flatMap((group) => group.skills);
}

const nothing: Lit = { skills: new Set(), proofs: new Set(), wires: [] };

/**
 * What a focus lights up. A skill lights itself and everything that proves it. A project or job
 * lights itself and every skill it proves. A focus on something the map does not hold lights nothing.
 */
export function lit(map: ProofMap, focus: Focus | null): Lit {
  if (!focus) return nothing;
  const skills = allSkills(map);

  if (focus.kind === "skill") {
    const skill = skills.find((each) => each.id === focus.id);
    if (!skill) return nothing;
    return {
      skills: new Set([skill.id]),
      proofs: new Set(skill.proofs),
      wires: skill.proofs.map((proof) => ({ skill: skill.id, proof })),
    };
  }

  if (!map.proofs.some((proof) => proof.id === focus.id)) return nothing;
  const proved = skills.filter((skill) => skill.proofs.includes(focus.id));
  return {
    skills: new Set(proved.map((skill) => skill.id)),
    proofs: new Set([focus.id]),
    wires: proved.map((skill) => ({ skill: skill.id, proof: focus.id })),
  };
}

/** How one thing stands while something is in focus: lit, dimmed, or as it is when nothing is. */
export type Standing = "lit" | "dim" | "idle";

export function standing(ids: ReadonlySet<string>, id: string, focused: boolean): Standing {
  if (!focused) return "idle";
  return ids.has(id) ? "lit" : "dim";
}

export function sameFocus(one: Focus | null, other: Focus | null): boolean {
  return one?.kind === other?.kind && one?.id === other?.id;
}
