import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../content/site.ts";
import { hasFigures, splitFigures } from "./text.ts";

const marked = (text: string, figures: string[]) =>
  splitFigures(text, figures)
    .map((piece) => (piece.figure ? `[${piece.text}]` : piece.text))
    .join("");

describe("splitFigures", () => {
  test("marks only the numbers, and keeps every other character", () => {
    assert.equal(
      marked("15 to 20 microservices, used by 4 production plants.", ["15 to 20", "4"]),
      "[15 to 20] microservices, used by [4] production plants.",
    );
    assert.equal(marked("32+ REST APIs in Java and Spring Boot.", ["32+"]), "[32+] REST APIs in Java and Spring Boot.");
    assert.equal(marked("A team of 12: code reviews.", ["12"]), "A team of [12]: code reviews.");
  });

  test("finds a figure as a whole token, not inside another number or word", () => {
    assert.equal(marked("rose from 5 to 157 seconds.", ["157"]), "rose from 5 to [157] seconds.");
    assert.equal(marked("rose from 5 to 157 seconds.", ["5"]), "rose from [5] to 157 seconds.");
    assert.equal(marked("Gepard 4 and 14 and 4", ["4"]), "Gepard [4] and 14 and 4");
    assert.equal(marked("27.7% of people, instead of 18.8%", ["27.7%"]), "[27.7%] of people, instead of 18.8%");
    assert.equal(marked("2nd place", ["2nd"]), "[2nd] place");
    assert.equal(marked("27.7% of people", ["7"]), "27.7% of people");
    assert.equal(marked("Version 7.", ["7"]), "Version [7].");
  });

  test("leaves a sentence whole when it has no figures, or none that are in it", () => {
    assert.deepEqual(splitFigures("No numbers here."), [{ text: "No numbers here.", figure: false }]);
    assert.equal(marked("No numbers here.", ["7"]), "No numbers here.");
  });

  test("hasFigures says whether each figure is there", () => {
    assert.ok(hasFigures("A team of 12.", ["12"]));
    assert.ok(!hasFigures("A team of 120.", ["12"]));
  });
});

describe("the key numbers in content/site.ts", () => {
  const { experience, featured, moreWork, projects } = site;
  const result = featured.project.result;
  const marked = [
    ...experience.main.facts.map((fact) => ({ text: fact.text, figures: fact.figures ?? [] })),
    { text: [result.benefit, result.cost].join(" "), figures: result.figures },
    ...moreWork.tiles.map((tile) => ({ text: tile.summary, figures: tile.figures ?? [] })),
    { text: projects.more.note ?? "", figures: projects.more.noteFigures ?? [] },
  ];

  test("every one stands in its sentence", () => {
    for (const { text, figures } of marked) assert.ok(hasFigures(text, figures), `${figures.join(", ")} not in: ${text}`);
  });

  test("a section marks five at most", () => {
    const count = (list: { figures: readonly string[] }[]) => list.reduce((sum, item) => sum + item.figures.length, 0);
    // Experience: the three facts, and the faster time of the query, which is marked by its row.
    assert.ok(count(marked.slice(0, experience.main.facts.length)) + 1 <= 5);
    assert.ok(result.figures.length <= 5);
  });

  test("the research result marks its cost as well as its benefit", () => {
    assert.ok(result.figures.some((figure) => result.benefit.includes(figure)));
    assert.ok(result.figures.some((figure) => result.cost.includes(figure)));
  });
});
